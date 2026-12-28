# Recorded sessions

These files are copies from the tests of [nanoflash](https://github.com/AlixANNERAUD/nanoflash) 0.3.3 (`crates/nanoflash/tests/transcripts`), with the license `MIT OR Apache-2.0`:

| File                     | Origin                                   |
| ------------------------ | ---------------------------------------- |
| `esp32-s3.transcript`    | `espressif/flash-esp32s3-usb.transcript` |
| `nano-33-ble.transcript` | `samba/flash-nano33ble.transcript`       |

A line with `>` holds the bytes that the page sends, and a line with `<` the bytes that the board sends. `..` stands for bytes with any value. A line with `!` is an event of the port. `../false_serial.ts` plays a file.

`updateSession` in `../installation.ts` makes the sessions of an update from the parts of `esp32-s3.transcript`. It adds the request for the digest of the partition table and an answer.
