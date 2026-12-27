# Fingerprint self-check probes

Run against a local HTTP origin (secure context needed for `mediaDevices`):

    python3 -m http.server 8098 --bind 127.0.0.1 &   # any page is fine
    node scripts/fp/hints.mjs     # UA / UA-CH (server headers + JS) / canvas ISA hashes
    node scripts/fp/probe.mjs     # WebGL renderer per ANGLE backend (vk/msaa/null)
    node scripts/fp/audio.mjs     # mediaDevices, OfflineAudioContext, voices, screen/DPI
    node scripts/fp/ff.mjs        # Firefox comparison + Pixelscan report parsing

Interpretation and results: `~/assistant/research/vm-anti-detection.md` (§1, §6, §9).
Baseline (2026-12-05, this VM, honest defaults): UA `X11; Linux x86_64`, UA-CH arch `arm`,
renderer `llvmpipe (LLVM 20.1.2, 128 bits)`, canvas FNV sRGB `984fec45` / p3 `5354823e`,
screen 1920x1080, 1 audioin + 1 audioout, 0 voices.
