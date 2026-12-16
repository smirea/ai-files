package com.stefan.tvbrightness;

import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONObject;

final class FancyLeds {
    static final String[] MODES = {"HDMI sync", "Rainbow", "Fire", "Read", "Firework", "Star",
        "Drip", "Particle", "Flow", "Ball", "Swing", "Breath", "Color", "Classic", "Pop",
        "Rock", "Absolute", "Electronic", "Ambient"};
    static final String[] SATURATION = {"low", "middle", "high"};
    static final String[] SPEED = {"Low", "Medium", "High"};
    private static final String CODES = "80818286878889909192939495969798999A9B9C9D";

    static int code(JSONObject state) {
        String raw = state.optString("25");
        if (raw.length() < 2) return -1;
        for (int i = 0; i < CODES.length(); i += 2)
            if (CODES.regionMatches(true, i, raw, 0, 2)) return i / 2;
        return -1;
    }

    static String scene(int code) {
        return CODES.substring(code * 2, code * 2 + 2) + "000000000000000000000000000000";
    }

    private final SecureRandom random = new SecureRandom();
    private final DataInputStream in;
    private final OutputStream out;
    private int seq = 1;
    private byte[] key = Config.LED_KEY.getBytes(StandardCharsets.US_ASCII);

    static JSONObject exchange(JSONObject changes) throws Exception {
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(Config.LED_IP, 6668), 1800);
            socket.setSoTimeout(2000);
            FancyLeds box = new FancyLeds(socket);
            if (changes != null) {
                JSONObject request = new JSONObject().put("protocol", 5)
                    .put("t", System.currentTimeMillis() / 1000)
                    .put("data", new JSONObject().put("dps", changes));
                box.send(13, ("3.5\0\0\0\0\0\0\0\0\0\0\0\0" + request).getBytes(StandardCharsets.UTF_8));
                box.receive(-1);
            }
            JSONObject state = box.status();
            if (changes != null && changes.has("20") && state.getBoolean("20") != changes.getBoolean("20")) {
                Thread.sleep(350);
                state = box.status();
                if (state.getBoolean("20") != changes.getBoolean("20"))
                    throw new IOException("Sync Box did not confirm LED power");
            }
            return state;
        }
    }

    private JSONObject status() throws Exception {
        send(16, "{}".getBytes(StandardCharsets.US_ASCII));
        String body = new String(receive(16), StandardCharsets.UTF_8);
        JSONObject reply = new JSONObject(body.substring(body.indexOf('{')));
        JSONObject state = reply.optJSONObject("dps");
        if (state == null) state = reply.getJSONObject("data").getJSONObject("dps");
        state.getBoolean("20");
        return state;
    }

    // Tuya 3.5 negotiates a fresh session key on every TCP connection.
    private FancyLeds(Socket socket) throws Exception {
        in = new DataInputStream(socket.getInputStream());
        out = socket.getOutputStream();
        byte[] local = new byte[16];
        random.nextBytes(local);
        send(3, local);
        byte[] reply = receive(4);
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        if (reply.length < 48 || !MessageDigest.isEqual(mac.doFinal(local), Arrays.copyOfRange(reply,16,48)))
            throw new IOException("Check the FancyLEDs local key");
        byte[] remote = Arrays.copyOf(reply, 16);
        send(5, mac.doFinal(remote));
        for (int i = 0; i < 16; i++) remote[i] ^= local[i];
        key = Arrays.copyOf(cipher(Cipher.ENCRYPT_MODE, Arrays.copyOf(local, 12)).doFinal(remote), 16);
    }

    private Cipher cipher(int mode, byte[] iv) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(mode, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
        return cipher;
    }

    private void send(int cmd, byte[] data) throws Exception {
        byte[] iv = new byte[12];
        random.nextBytes(iv);
        ByteBuffer packet = ByteBuffer.allocate(50 + data.length);
        packet.putInt(0x6699).putShort((short)0).putInt(seq++).putInt(cmd).putInt(data.length + 28);
        Cipher aes = cipher(Cipher.ENCRYPT_MODE, iv);
        aes.updateAAD(packet.array(), 4, 14);
        packet.put(iv).put(aes.doFinal(data)).putInt(0x9966);
        out.write(packet.array());
    }

    private byte[] receive(int expected) throws Exception {
        for (int i = 0; i < 6; i++) {
            byte[] header = new byte[18];
            in.readFully(header);
            ByteBuffer h = ByteBuffer.wrap(header);
            int len = h.getInt(14);
            if (h.getInt(0) != 0x6699 || len < 32 || len > 65536) throw new IOException("Invalid Tuya frame");
            byte[] iv = new byte[12], encrypted = new byte[len - 12];
            in.readFully(iv);
            in.readFully(encrypted);
            if (in.readInt() != 0x9966) throw new IOException("Invalid Tuya trailer");
            Cipher aes = cipher(Cipher.DECRYPT_MODE, iv);
            aes.updateAAD(header, 4, 14);
            byte[] plain = aes.doFinal(encrypted);
            if (expected == -1 || h.getInt(10) == expected)
                return Arrays.copyOfRange(plain, 4, plain.length);
        }
        throw new IOException("Missing Tuya reply");
    }
}
