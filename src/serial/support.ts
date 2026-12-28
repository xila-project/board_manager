/** Whether the browser can open a serial port. The name of the browser is not a test. */
export function hasWebSerial(browser: Navigator = navigator): boolean {
  return "serial" in browser;
}
