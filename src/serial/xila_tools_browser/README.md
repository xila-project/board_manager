# Browser module of xila-project/tools

These files are a build of `crates/browser` of [xila-project/tools](https://github.com/xila-project/tools) at the commit `6f58aebe099db586f880029c371a67fa0f0ed210`. Do not change them here.

The archive `xila-tools-browser.tar.gz` of this build has the SHA-256 `3314f87a69ca3bb76312a2243355c8a7559c8ded09aeda54fa28adb012789850`. To compare or to replace the files, run this command in a checkout of `tools` at the commit:

```sh
mise run build:browser
```

Then compare `target/xila-tools-browser.tar.gz.sha256` with this file, and copy the files of `target/browser-module/`, without `xila_tools_browser_bg.wasm.d.ts`. If the version of the console protocol changed, change `CONSOLE_PROTOCOL` in `../console_module.ts`. Decision record [0011](../../../documentation/decisions/0011-manage-a-board-with-the-module-and-the-registry.md) gives the reason for the copy.

A unit test compares the files with these SHA-256 digests. Replace the digests together with the files:

```text
4bc0da47de324484bb545095040873368d0e9a88dd49127f5216335430d30cc6  xila_tools_browser.d.ts
594b24723bbcaafba0b6b728154893b232009ab42bf455ff71079b40bdce9de0  xila_tools_browser.js
265cf426440c07d30b8d31c9b92c1750a9108192697d95d1eff9cdcb1cca6a5b  xila_tools_browser_bg.wasm
```
