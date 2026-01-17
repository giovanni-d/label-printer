# Thermal Label Printer

Deno scripts for printing labels with Bluetooth thermal printers using CPCL
commands.

## Setup

Create a `.env` file with your printer's MAC address (bluetooth will auto
connect to it):

```
PRINTER_MAC="aa:bb:cc:dd:ee:ff"
```

## Usage

### Print

```bash
deno task start
```

### Interactive REPL

```bash
deno task repl
```

## Tasks

| Task                | Description              |
| ------------------- | ------------------------ |
| `deno task start`   | Print a sample label     |
| `deno task repl`    | Interactive printer REPL |
| `deno task fmt`     | Check formatting         |
| `deno task fmt:fix` | Fix formatting           |
| `deno task lint`    | Run linter               |

## References

https://www.zebra.com/content/dam/support-dam/en/documentation/unrestricted/guide/software/cpcl-link-os-pg-en.pdf
