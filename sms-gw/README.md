# SMS Gateway

Self-hosted SMS gateway for the Luckfox Pico Max (256 MB RAM) and Quectel EC21-EUX. The device will use the same cellular modem for LTE internet access and SMS transmission/reception, with PocketBase on a remote server handling authentication, message queues and storage.

## Build environment

- Host: CachyOS, x86_64
- Container: `docker.io/luckfoxtech/luckfox_pico:1.0` (Ubuntu 22.04)
- Runtime: rootless Podman
- SDK: [Luckfox Pico SDK](https://github.com/LuckfoxTECH/luckfox-pico)
- Board target: `RV1106_Luckfox_Pico_Pro_Max`
- Boot medium: SD card
- Kernel: Linux 5.10.160, ARMv7
- Root filesystem: Buildroot, ext4
- Toolchain: `arm-rockchip830-linux-uclibcgnueabihf`

Select the board with `./build.sh lunch` and choose the Pro/Max, SD_CARD and Buildroot options. The existing container can be resumed with `podman start -ai luckfox-builder`.

## Kernel configuration

The kernel was configured using `./build.sh kernelconfig`. The generated configuration enables the following drivers as built-ins (`=y`):

| Option | Purpose |
| --- | --- |
| `CONFIG_USB_NET_DRIVERS` | USB network driver framework |
| `CONFIG_USB_USBNET` | USB network device support |
| `CONFIG_USB_NET_QMI_WWAN` | QMI cellular network interface |
| `CONFIG_USB_WDM` | Modem control interface |
| `CONFIG_USB_SERIAL` | USB serial subsystem |
| `CONFIG_USB_SERIAL_WWAN` | Cellular USB serial support |
| `CONFIG_USB_SERIAL_OPTION` | AT-command serial interfaces |
| `CONFIG_PPP`, `CONFIG_PPP_ASYNC` | Optional serial PPP connectivity |

The supplied configuration log explicitly shows USB network drivers changing from disabled to enabled. It compares a compact configuration with an expanded kernel configuration, so other newly printed settings cannot all be attributed to manual changes.

Additional enabled features in the generated configuration include USB Ethernet (CDC Ethernet, NCM and ASIX), USB ACM, CP210x and FTDI serial adapters, GNSS, QRTR, USB/IP, USB gadget functions and kernel TLS. These are not all required by the gateway. USB/IP, gadget functions and unrelated adapters can be reviewed for removal after the initial hardware tests; ordinary HTTPS does not require kernel TLS.

Existing SD/MMC, ext4, Rockchip Ethernet, USB controller/PHY, device filesystem, watchdog and basic networking support were retained in the visible configuration. The vendor CMA reservation (66 MB), boot layout, multimedia stack and uClibc toolchain have not been intentionally changed.

## Configuration files

Keep the following files in `config/` at the gateway repository root, outside the vendor SDK checkout:

- `luckfox_rv1106_linux_defconfig`: saved kernel defconfig for reproducible builds.
- `kernel.config`: expanded kernel configuration for inspection.
- `BoardConfig-SD_CARD-Buildroot-RV1106_Luckfox_Pico_Pro_Max-IPC.mk`: selected board configuration.

Export the actual saved files from the SDK instead of reconstructing them from terminal diff output:

```bash
# From the sms-gw repository on the host
mkdir -p config
cp luckfox-pico/sysdrv/source/kernel/arch/arm/configs/luckfox_rv1106_linux_defconfig config/
cp luckfox-pico/sysdrv/source/kernel/.config config/kernel.config
cp luckfox-pico/project/cfg/BoardConfig_IPC/BoardConfig-SD_CARD-Buildroot-RV1106_Luckfox_Pico_Pro_Max-IPC.mk config/
```

Record the SDK revision with `git -C luckfox-pico rev-parse HEAD`. To reproduce the kernel configuration, use that SDK revision, select the board and copy the saved defconfig into the SDK's `sysdrv/source/kernel/arch/arm/configs/` directory before building.

## Remaining work

- Verify the saved defconfig matches the intended settings and enable required Buildroot packages (QMI tools, CA certificates, network diagnostics and serial terminal).
- Verify USB host mode and the modem's USB product ID/driver binding.
- Compile and boot the image, then verify QMI LTE connectivity and SMS transmission/reception while LTE remains active.
- Cross-compile and integrate the Rust gateway daemon; use outbound HTTPS to PocketBase.

## Build and test

Inside the build container, from `/home`:

```bash
./build.sh check
./build.sh kernel
./build.sh
```

The full build is required to package a bootable firmware image. Review any errors and test the image on SD card before deploying it.

**Status:** Kernel configuration completed. Buildroot package changes, compilation, boot, modem operation and gateway integration have not yet been verified.
