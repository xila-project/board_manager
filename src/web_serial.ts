/** A phone or a tablet has no mouse. The name of the system is not a test. */
export function isComputer(): boolean {
  return matchMedia("(hover: hover) and (pointer: fine)").matches;
}

/** Whether the browser can open a serial port. The name of the browser is not a test. */
export function hasWebSerial(browser: Navigator = navigator): boolean {
  return "serial" in browser;
}
