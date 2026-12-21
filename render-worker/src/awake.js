import { spawn } from "node:child_process";
import { log } from "./log.js";

// While a render runs, Windows must not turn the screen off, start the screen saver, lock or sleep:
// then CS2's window isn't shown, every frame waits ("QueuePresentAndWait ... without a present event"),
// recording runs at 2-3 frames a second and the job times out. A small hidden PowerShell asks Windows
// to keep the display and the system on (SetThreadExecutionState) until the job is done.
const SCRIPT = `
Add-Type -Namespace CSHL -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
# ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED
[CSHL.Power]::SetThreadExecutionState([uint32]"0x80000003") | Out-Null
while ($true) { Start-Sleep -Seconds 30; [CSHL.Power]::SetThreadExecutionState([uint32]"0x80000003") | Out-Null }
`;

/** Keeps the screen and the PC awake until the returned function is called. Never fails a job. */
export function keepAwake() {
  if (process.platform !== "win32") return () => {};
  let child = null;
  try {
    child = spawn("powershell", ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", SCRIPT], {
      windowsHide: true,
      stdio: "ignore",
    });
    child.on("error", (e) => log(`keep-awake not available: ${e.message}`));
  } catch (e) {
    log(`keep-awake not available: ${e.message}`);
  }
  return () => {
    try {
      child?.kill();
    } catch {
      // already gone
    }
  };
}
