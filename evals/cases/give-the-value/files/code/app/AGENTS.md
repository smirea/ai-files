# test-vm

The `vm` script runs one throwaway Linux VM on this Mac, for trying things out. Nothing on it matters.

- `./vm up` starts it, `./vm down` stops it, `./vm status` shows its state.
- `./vm pair` makes a pairing link for the remote app on a phone or another computer. A link works once and expires after 15 minutes.
- The VM's screen is on VNC port 5901. The first `./vm up` makes a VNC password and keeps it in `~/.config/test-vm/vnc-password`.
