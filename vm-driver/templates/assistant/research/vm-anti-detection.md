# VM choice for anti-detection agent browsers — measured findings

Date: 2026-12-05 · Host: `agentvm` (Apple Silicon, Apple Virtualization.framework) · Guest: Ubuntu 24.04.5 LTS aarch64
All browser numbers below were measured in this VM with Playwright (headed, X display `:0`) unless marked otherwise.

## TL;DR

1. **This VM is good enough for DataDome-class targets today**, and the reason is not the fingerprint — it is that
   public/vendor detectors weight **automation channel + string coherence + IP reputation** far above VM/GPU evidence.
   Measured on Pixelscan: our VM's GPU/software-rendering signals were **not flagged at all**; only
   `Webdriver` / `CDP` / `IsDevtoolOpen` were, and `zsb` already clears the webdriver flag.
2. **The one thing this VM can never have is a real GPU.** Apple Virtualization.framework gives Linux guests a
   *scanout-only* virtio-GPU: no virgl, no Venus, no host 3D. Chrome therefore always renders through
   SwiftShader or llvmpipe, and installing `mesa-vulkan-drivers` changes nothing (verified: `virtio_icd.json`
   present → `vkEnumeratePhysicalDevices → ERROR_INITIALIZATION_FAILED`).
   Sources: Apple dev forum (only Metal device in a Linux VM is Apple's paravirt GPU device),
   apple/container#62, cirrus-vm/cirruscli#82 ("virtio-gpu-pci … currently scanout only"), Tart#1032.
3. **So: if a target genuinely requires GPU-backed pixels, you must change host, not guest image.** Best options,
   ranked in the matrix below: x86-64 cloud VM with a real NVIDIA GPU (Windows guest = mainstream identity),
   or a macOS/Parallels guest on the same Mac (Apple GPU, but the renderer string itself names the
   paravirtual device, so it is not a stealth win).
4. **If you stay here, the highest-value work is not VM choice** — it is (a) a CDP-free automation channel,
   (b) identity coherence (we found and fixed two self-inflicted tells today), (c) IP/session reputation.

## 1. Measured baseline (this VM)

| Surface | Value (honest defaults) | Verdict |
| --- | --- | --- |
| WebGL renderer (Chrome, `--webgpu`) | `ANGLE (Mesa, Vulkan 1.4.318 (llvmpipe (LLVM 20.1.2 128 bits) (0x00000000)), llvmpipe)` | software — honest, incoherent with mainstream |
| WebGL renderer (Chrome, headless/no `--webgpu`) | `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)` | software — a known scraping cluster (≈2.6 % of real traffic on amiunique.org) |
| WebGL renderer (Firefox 1572 build) | vendor `Mesa`, renderer `llvmpipe, or similar` | software |
| `navigator.userAgent` | `Mozilla/5.0 (X11; Linux x86_64) … Chrome/159.0.0.0 Safari/537.36` | **this is what real Chrome emits on Linux, including arm64** |
| `navigator.platform` / `appVersion` | `Linux x86_64` | authentic (UA-reduction reduces Linux→`Linux x86_64`; arm64 Chromium reports the same) |
| UA-CH high entropy | `architecture:"arm"`, `bitness:"64"`, `formFactors:["Desktop"]`, `platformVersion:""`, `model:""` | authentic arm64 Chrome profile |
| `navigator.webdriver` | `false` (with `--disable-blink-features=AutomationControlled`) | clean |
| screen | was `1280x800`, `0mm x 0mm` output `Virtual-1`, dpr 1 → **now `1920x1080`, 508x286 mm, 96 DPI** | fixed today, see §4 |
| audio | `enumerateDevices()` → 1 `audioinput` + 1 `audiooutput`; `OfflineAudioContext` renders; `speechSynthesis.getVoices()` → `[]` | audio stack fine (virtio-snd); empty voice list is normal for Chrome/Linux without speech-dispatcher |
| fonts | Noto/DejaVu/Liberation only, `fc-match Arial` → Noto Sans substitute | thin Linux font set; a weak but real cluster signal |
| timezone / locale | local TZ matching egress IP geo, `en-US`; `/etc/default/locale` = `en_US.UTF-8` | coherent (TZ + WebRTC local IP agree with the exit) |
| DMI / kernel (non-web) | `sys_vendor: Apple Inc.`, `product: Apple Virtualization Generic Platform`, `bios 2167.0.0.0.0`, `kernel 7.0.0-44-generic`, no swap, hostname `agentvm` | only visible to local code, not to web pages |

## 2. Two self-inflicted tells found and fixed today

### 2.1 `--user-agent … Linux aarch64` was a net negative

Measured A/B on this VM:

| | UA override `X11; Linux aarch64` (old `zsb` default) | honest defaults |
| --- | --- | --- |
| UA | `X11; Linux aarch64` — **no Chrome build ever emits this** (Linux UA token is a compile-time constant `X11; Linux x86_64`) | `X11; Linux x86_64` ✔ authentic |
| `userAgentData.getHighEntropyValues()` | `architecture:""`, `bitness:""`, `formFactors:[]` — **Chromium blanks UA-CH entropy when the UA is overridden** | `arm` / `64` / `["Desktop"]` ✔ |
| `navigator.platform` | `Linux x86_64` (unchanged → now *contradicts* the UA it claims) | `Linux x86_64` ✔ matches |

So the override bought an "ARM honest" label at the cost of a UA string that is not in Chrome's
reduction table **plus** missing high-entropy hints, which is exactly the "scraper with a hand-rolled UA"
shape. `zsb` now launches with **no UA override** (set `ZSB_UA=aarch64` to restore the old behaviour in one line).
**Verified after the change (2026-12-05):** with honest defaults, a DataDome-protected multi-step search
passed with zero challenge on a **fresh profile**. So this identity is not a DataDome tell.

### 2.2 `zsb open` was silently broken (fixed)

`ensure_single()` used `while read -r s` with `s` not `local`; `read` clears its variable on EOF, so every
`zsb open` launched Chrome with `--session ''`, agent-browser died on `Invalid session name ''`, and the
caller silently fell back to a raw, unhardened browser. This is why the first Pixelscan run today reported
`Webdriver: Detected`. Fixed in `scripts/zsb` + `/home/admin/bin/zsb` (`local … s`, session markers
`$STATE/sess-*` now actually written so single-instance enforcement works, `session_for` no longer appends a
stray `-`). Verified: `zsb open https://pixelscan.net/bot-or-human/` → `session=pixelscan-net`.

## 3. What a detector actually flags here (measured, Pixelscan `bot-check`)

| Engine | Flagged | Not flagged |
| --- | --- | --- |
| Playwright Chromium **without** automation-controlled off | `Webdriver` (37 params), `CDP` (2), `IsDevtoolOpen` | WebGL, GPU, Canvas, Timezone, `HeadlessChrome`, `HeadlessChromeProperties`, `TamperedFunctions`, Navigator (73), WebRTC |
| `zsb` hardened Chromium (headed, webdriver off) | `CDP` (2 params), `IsDevtoolOpen` | same as above — **no GPU/VM category appeared at all** |
| Playwright Firefox (JWP, no CDP) | `Navigator`, `Webdriver`, `NavigatorWebdriver`, `Plugins` | **no `CDP`, no `IsDevtoolOpen`** |

Reading: the binding constraint on this VM is the **automation channel**, not the VM.
* CDP-driven Chromium is detectable through CDP side-channels (`Runtime.enable` object-getter traps,
  devtools presence) regardless of how clean the fingerprint is. Mitigations: WebDriver-BiDi or
  CDP-patched drivers (`nodriver`, `rebrowser-patches`) or a Gecko engine — but stock Gecko then exposes
  `navigator.webdriver=true`, which needs Camoufox-style patching.
* DataDome's published stack (ML profiling, behaviour, sensor, **pixel fingerprint**, CDP detection, plus
  IP/proxy heuristics on the *first request*, before the sensor) means: clean TLS, clean IP, and no CDP
  matter more than the GL string. A DataDome test run passed with honest `llvmpipe`, which is the practical proof.

## 4. Cheap wins already applied in this VM

* `xrandr --output Virtual-1 --mode 1920x1080` + `xrandr --fbmm 508x286` → `screen` is now
  `1920x1080 / availHeight 1053 / 24-bit / dpr 1`, X `96x96 dpi`. Gone: the `1280x800 @ 0mm x 0mm`  no-EDID signature. `zsb open` now re-applies both commands via `fix_display()` (idempotent, skipped unless
  the output really is `Virtual-1`), so it survives reboots as long as launches go through `zsb`.
  (`Virtual-1` only exists because Xorg falls back to software `modesetting`; the modes list is llvmpipe-provided,
  so 2560x1600 etc. are also available.)
* `locale-gen en_US.UTF-8` + `update-locale LANG=en_US.UTF-8`, **and** `export LANG=en_US.UTF-8` inside `zsb`
  (the agent shell still runs `LANG=C.UTF-8`, and Chrome inherits the shell env, not the login default).
* Installed `mesa-vulkan-drivers`, `vulkan-tools`, `mesa-utils`, `espeak-ng` — **no fingerprint effect**
  (Vulkan device list is still only llvmpipe); keep them, they at least make `vulkaninfo`/EGL behave sanely.

## 5. VM / image options ranked (the actual question)

| Option | GPU / pixels | Identity coherence | Effort & cost | Verdict |
| --- | --- | --- | --- | --- |
| **This VM (Apple VZ, Ubuntu aarch64)** | none — llvmpipe/SwiftShader forever | honest arm64-Linux-Chrome profile (a thin, ~server-shaped population); fonts thin | 0 (already running) | **Adequate for DataDome/reCAPTCHA today.** Ceiling is GPU-dependent targets. |
| x86-64 cloud VM **with real NVIDIA GPU** (AWS `g5/g6`, Latitude, Scaleway, Hostkey, OVH) + Windows or Linux guest | real GPU; `ANGLE (NVIDIA, NVIDIA …, Direct3D11 vs_5_0 ps_5_0, D3D11)` on Windows = mainstream cluster | best possible: real GL + real pixels + mainstream UA/ISA + real font set | $$ + datacenter IP (needs residential/4G proxy anyway) | **Best if you need GPU evidence.** Datacenter IP is the new weak point — pair with mobile proxy. |
| **Parallels Desktop / UTM (QEMU) Linux guest on this same Mac** with `virtio-vga-gl` + virglrenderer/Venus | host-backed GL/Vulkan via MoltenVK → renderer names Apple GPU (paravirt), *not* llvmpipe | macOS-host, ARM identity; string still names a virtual device, but a GPU-backed one and pixel-coherent | Medium (Parallels paid; UTM free but macOS GL stack is awkward) | **The only in-Mac route to GPU-backed pixels for a Linux guest.** Worth a spike if GPU targets matter. |
| **macOS guest (Tart / UTM)** | Apple paravirt Metal; Chrome reports `ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual Device…)` | macOS identity good for fonts/TLS/H2, but the renderer string itself says *virtual* | Medium; macOS guests on VZ are the licensed path | Not a WebGL-stealth win. Only if you need a real macOS TLS/H2 profile. |
| **krunkit/ezvm + `VZVirtioGPUDevice`** (macOS 27 / macOS 26.4 SDK, Venus+MoltenVK) | host 3D via Venus; renderer would name the Apple GPU through MoltenVK | as above | High (new, hypervisor-level, community recipes: krunkit + Podman) | Watch-list. First credible "real GPU in a Linux VM on Apple Silicon" path. |
| **x86-64 Chrome emulation inside this VM** — binfmt+`qemu-user` (Scrapfly's method) or **FEX-Emu** | still llvmpipe, but canvas rasterisation hashes as **x86-64** instead of arm | kills the arm ISA leak, keeps x86_64 UA honest | Low-medium (amd64 sysroot + Chrome .deb; FEX is much faster than qemu-user) | **Interesting experiment**: cheapest way to stop leaking arm64 arithmetic without leaving the VM. |
| **Cloud browsers / device farms** (Browserbase, Kernels, Anchor, Browserless, Morph; AWS Device Farm for real Android) | vendor GPUs; Anchor/Browserbase document `virtual-gpu` modes | vendor-managed profiles, often residential egress | $$$, per-minute | Not a VM answer, but it is what teams pick when they need GPU + residential IP in one bill. Note vendor IP reputation becomes shared. |
| Docker images (Camoufox `muloysn/camoufox`, CamouFlask, Multilogin/GoLogin containers) | still llvmpipe inside; Camoufox docs explicitly **recommend leaving `llvmpipe` honest** (spoofing an Intel profile on non-Intel pixels "reads as server") | Firefox-based, C++-patched `webdriver`/WebRTC/BiDi, `--disable-gpu` recommended on containers | Low | **These are profile tools, not GPU VMs.** If you adopt one, adopt its *patching* (Gecko, no CDP), not its VM. |

### Why "just pick a different image" does not help here
Every Linux image on this hypervisor inherits the same scanout-only GPU, and every anti-detect *image*
(Camoufox/CamouFlask/Multilogin) is the same llvmpipe reality plus profile spoofing. VM *distro* choice is
noise; **hypervisor GPU capability and IP reputation are the variables that matter.**

## 6. ISA leakage: the vector that no flag fixes (new)

`scrapfly.dev/posts/display-p3-canvas-cpu-architecture` (2026-10-18) shows a `display-p3` canvas raster
splits by **build ISA**, proven by running the same Chromium package natively x86-64 and under `qemu-user`
arm64 on one host: arm64 builds hash `a01f0ec4`, x86-64 `44f9862a` (sRGB identical `1ebddf23`). Their
conclusion: `navigator.platform`, the UA, and even UA-CH `architecture` are "weak witnesses a spoofing stack
can set"; CPU-rasterised canvas bytes are not, and *"a scraper that presents a Mac or Android phone from an
x86-64 server spoofs one anyway"*.

Our measurement on this VM (Chrome 159, arm64 build):

| fill | pixel | FNV-1a of full RGBA |
| --- | --- | --- |
| sRGB `rgb(255,51,153)` | `255.51.153.255` | `984fec45` |
| `color(display-p3 1 0.2 0.6)` | `255.0.155.255` | `5354823e` |

Identical with and without the UA override — i.e. rasterisation is independent of every identity string,
and deterministic across runs (stable identity, good) but **llvmpipe+NEON specific**, so it clusters with
other ARM-software-raster traffic. Practical stance: stay honest (never fake the arch hint), and if a
target ever cross-checks raster hash against claimed platform, the only fixes are the ISA options in §5
(FEX/qemu x86 build) or a different host.

## 7. Recommendation

1. **Stay on this VM for DataDome-class work.** Keep honest strings (default UA, `arm` hints, `llvmpipe`
   renderer), keep `--no-webmcp`, headed X session, persistent profile, `zsb` pacing. (Re-verified
   post-UA-change with zero challenge.)
2. **Kill the CDP signal** when a target escalates: try `nodriver`/BiDi or Camoufox on this same VM. That is
   a bigger marginal gain than any VM swap measured here.
3. **If a target needs GPU pixels** (Kasada/Reblaze-style pixel fingerprinting, WebGL-heavy ad verification):
   rent an x86-64 GPU instance with a Windows/Linux+NVIDIA guest and pair it with a residential/4G proxy.
   Do this *only* if a real block is observed — Pixelscan and DataDome did not care.
4. **Do not chase a macOS guest** for GPU reasons; the paravirtual renderer string names itself as virtual.
5. Keep `research/vm-anti-detection.md` current; the durable lesson is
   *automation channel > identity coherence > IP > hardware class*.

## 8. Residual risks / open items

* `CDP` + `IsDevtoolOpen` remain flagged on Chromium (Pixelscan). Untested here: `nodriver`,
  `rebrowser-patches`, BiDi-only drivers, Camoufox's BiDi/WebRTC patches.
* **IP is the dominant unsolved risk on DataDome-class targets** (pre-sensor IP/proxy scoring); proxy
  rotation is still a TODO (no script exists yet).
* No verification of the Parallels/UTM Venus path (needs the host Mac) — if you want, run
  `eglinfo`/`glxinfo` + this doc's §6 probe inside such a guest and we can decide from data.
* Empty `speechSynthesis.getVoices()` — authentic-looking for Chrome/Linux, but unverified against a real
  desktop Chrome; `speech-dispatcher` would populate it if it ever matters.
* Datacenter-egress TLS/H2 profile not compared against residential Chrome.
* `xrandr` normalization only runs inside `zsb open`; a Chrome started by any other path (Playwright probes,
  `agent-browser` directly) inherits whatever resolution the display happens to have.

## 9. Reproduce

* Probes (now in-repo, see `scripts/fp/README.md`): `scripts/fp/probe.mjs` (renderer per ANGLE backend),
  `scripts/fp/hints.mjs` (UA-CH server-side + canvas ISA hashes), `scripts/fp/audio.mjs`
  (audio/devices/screens), `scripts/fp/ff.mjs` (Firefox + report parsing).
* Pixelscan verdicts: `/tmp/fp2/ps1.txt` (raw Chromium), `ps3.txt` (`zsb`), `ff-report.txt` (Firefox).
