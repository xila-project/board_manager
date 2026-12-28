export interface SupportedBoard {
  /** The identifier in the names of the release files. */
  readonly identifier: string;
  readonly name: string;
  /** The chip name of the manifests and of nanoflash. */
  readonly chip: string;
  readonly chipName: string;
  /** Xila shows its interface on the screen of the board. */
  readonly screen?: boolean;
  /** The image mounts a microSD card, which an installation does not erase. */
  readonly memoryCard?: boolean;
  /**
   * The build fills the firmware image with 0xFF up to the end of its partition.
   * An installation then also erases the data that earlier releases stored there
   * (decision record 0007).
   */
  readonly fillFirmware?: boolean;
  /**
   * The day of the first release whose storage this release can read. Set it
   * when an earlier release has the same partition table and another storage
   * format, also when its table is at another place of the flash memory:
   * nanoflash does not see this difference, so the page asks for the day of the
   * build (decision record 0009).
   */
  readonly storageSince?: string;
  /**
   * An image for each development board with this chip. The website records no
   * test of these images on a board.
   */
  readonly generic?: boolean;
}

/**
 * The boards with release files. The development release workflow of
 * xila-project/platforms makes these files. The order is the one of the page.
 */
export const BOARDS: readonly SupportedBoard[] = [
  {
    identifier: "wt32-sc01-plus",
    name: "WT32-SC01 Plus",
    chip: "esp32-s3",
    chipName: "ESP32-S3",
    screen: true,
    memoryCard: true,
    storageSince: "2026-12-28",
  },
  {
    identifier: "wt32-sc01",
    name: "WT32-SC01",
    chip: "esp32",
    chipName: "ESP32",
    screen: true,
    storageSince: "2026-12-28",
  },
  {
    identifier: "nano-33-ble",
    name: "Arduino Nano 33 BLE",
    chip: "nrf52840",
    chipName: "nRF52840",
    fillFirmware: true,
  },
  {
    identifier: "esp32-generic",
    name: "ESP32 generic board",
    chip: "esp32",
    chipName: "ESP32",
    generic: true,
    storageSince: "2026-12-28",
  },
  {
    identifier: "esp32-s3-generic",
    name: "ESP32-S3 generic board",
    chip: "esp32-s3",
    chipName: "ESP32-S3",
    generic: true,
  },
  {
    identifier: "esp32-c3-generic",
    name: "ESP32-C3 generic board",
    chip: "esp32-c3",
    chipName: "ESP32-C3",
    generic: true,
  },
  {
    identifier: "esp32-c6-generic",
    name: "ESP32-C6 generic board",
    chip: "esp32-c6",
    chipName: "ESP32-C6",
    generic: true,
  },
];
