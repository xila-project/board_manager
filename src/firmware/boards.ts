export interface SupportedBoard {
  /** The identifier in the names of the release files. */
  readonly identifier: string;
  readonly name: string;
  /** The chip name of the manifests and of nanoflash. */
  readonly chip: string;
  readonly chipName: string;
  /** Xila shows its interface on the screen of the board. */
  readonly screen?: boolean;
  /**
   * The USB vendors of the serial bridges that this board can have, if they are
   * not `USUAL_BRIDGES`. A board without a bridge has its identifiers in the
   * manifest.
   */
  readonly bridges?: readonly number[];
  /**
   * The image mounts a microSD card, which an installation does not erase. The
   * value is the day of the first release whose cards this release can read.
   */
  readonly memoryCard?: string;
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
   * The storage of a release before `storageSince` is at another place, and the
   * board has no partition table that shows this. The firmware then formats the
   * new place, so an update deletes the old storage.
   */
  readonly storageMoved?: boolean;
  /**
   * The firmware of the release has no console protocol, so the page can write
   * it, but not connect to the board. The build compares this value with the
   * firmware image.
   */
  readonly withoutConsole?: boolean;
  /** Remove it after a test of the pinned release on a real board. */
  readonly untested?: boolean;
  /**
   * An image for each development board with this chip. The website records no
   * test of these images on a board.
   */
  readonly generic?: boolean;
}

const SILICON_LABS = 0x10c4;

/** The USB vendors of the serial bridges on most development boards. */
export const USUAL_BRIDGES: readonly number[] = [
  SILICON_LABS,
  0x1a86, // WCH, CH340 and CH910x
  0x0403, // FTDI
  0x067b, // Prolific
];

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
    memoryCard: "2026-12-28",
  },
  {
    identifier: "wt32-sc01",
    name: "WT32-SC01",
    chip: "esp32",
    chipName: "ESP32",
    screen: true,
    bridges: [SILICON_LABS],
    storageSince: "2026-12-28",
  },
  {
    identifier: "nano-33-ble",
    name: "Arduino Nano 33 BLE",
    chip: "nrf52840",
    chipName: "nRF52840",
    fillFirmware: true,
    storageSince: "2026-12-28",
    storageMoved: true,
    withoutConsole: true,
    untested: true,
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
    withoutConsole: true,
  },
  {
    identifier: "esp32-c6-generic",
    name: "ESP32-C6 generic board",
    chip: "esp32-c6",
    chipName: "ESP32-C6",
    generic: true,
  },
];
