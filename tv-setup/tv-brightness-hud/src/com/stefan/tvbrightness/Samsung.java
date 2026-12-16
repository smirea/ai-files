package com.stefan.tvbrightness;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Scanner;
import org.json.JSONObject;

final class Samsung {
    private static final String CALL = "busctl --system call org.tizen.tv.avoc /org/tizen/tv/avoc org.tizen.tv.avoc.AvOutputControl ";
    final int level;
    final boolean auto;

    private Samsung(int level, boolean auto) {
        this.level = level;
        this.auto = auto;
    }

    static Samsung exchange(Integer level, Boolean auto) throws Exception {
        String cmd = "";
        if (level != null) cmd += CALL + "SetBacklight ii " + level + " 1 >/dev/null && ";
        if (auto != null) {
            for (int i = 0; i <= 1; i++)
                cmd += CALL + "SetEcoSensor ii " + i + " " + (auto ? 1 : 0) + " >/dev/null && ";
        }
        cmd += CALL + "GetBacklight i 0 && " + CALL + "GetEcoSensor i 0";
        HttpURLConnection conn = (HttpURLConnection) new URL(Config.VETRO_URL).openConnection();
        try {
            conn.setConnectTimeout(1800);
            conn.setReadTimeout(3000);
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Authorization", "Bearer " + Config.VETRO_TOKEN);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setDoOutput(true);
            try (OutputStream out = conn.getOutputStream()) {
                out.write(new JSONObject().put("cmd", cmd).toString().getBytes(StandardCharsets.UTF_8));
            }
            try (Scanner response = new Scanner(conn.getInputStream(), "UTF-8").useDelimiter("\\A")) {
                JSONObject result = new JSONObject(response.next());
                String[] parts = result.getString("output").trim().split("\\s+");
                if (!result.getBoolean("ok") || parts.length != 6 || !"0".equals(parts[2]) || !"0".equals(parts[5]))
                    throw new java.io.IOException("Check Vetro brightness controls");
                return new Samsung(Integer.parseInt(parts[1]), "1".equals(parts[4]));
            }
        } finally {
            conn.disconnect();
        }
    }
}
