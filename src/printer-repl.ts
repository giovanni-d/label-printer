/**
 * Bluetooth Printer REPL - Interactive session with a Bluetooth printer
 */
import { BluetoothPrinter, type PrinterConfig } from "./bluetooth-printer.ts";

interface ReplConfig extends PrinterConfig {
  prompt?: string;
  historySize?: number;
  keepaliveInterval?: number;
  autoReconnect?: boolean;
}

class PrinterRepl {
  private printer: BluetoothPrinter;
  private running = false;
  private prompt: string;
  private history: string[] = [];
  private historySize: number;
  private keepaliveInterval: number;
  private keepaliveTimer: number | null = null;
  private autoReconnect: boolean;
  private reconnecting = false;

  constructor(config: ReplConfig) {
    this.printer = new BluetoothPrinter(config);
    this.prompt = config.prompt ?? "printer> ";
    this.historySize = config.historySize ?? 100;
    this.keepaliveInterval = config.keepaliveInterval ?? 1000;
    this.autoReconnect = config.autoReconnect ?? true;

    this.printer.onData = (data, text) => {
      console.log(`\n< ${text.trim()}`);
      console.log(`< (hex: ${this.toHex(data)})`);
      this.printPrompt();
    };

    this.printer.onDisconnect = () => {
      this.stopKeepalive();
      if (this.autoReconnect && this.running && !this.reconnecting) {
        this.tryReconnect();
      } else {
        console.log("Use .reconnect to reconnect.");
        this.printPrompt();
      }
    };
  }

  private async tryReconnect(): Promise<void> {
    this.reconnecting = true;
    console.log("Attempting to reconnect...");
    for (let i = 0; i < 3; i++) {
      try {
        await this.printer.connect();
        this.startKeepalive();
        console.log("Reconnected!");
        this.printPrompt();
        this.reconnecting = false;
        return;
      } catch {
        console.log(`Reconnect attempt ${i + 1}/3 failed...`);
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    console.log("Auto-reconnect failed. Use .reconnect to try manually.");
    this.printPrompt();
    this.reconnecting = false;
  }

  private startKeepalive(): void {
    this.stopKeepalive();
    this.keepaliveTimer = setInterval(async () => {
      if (this.printer.isConnected && !this.reconnecting) {
        await this.printer.ping();
      }
    }, this.keepaliveInterval);
  }

  private stopKeepalive(): void {
    if (this.keepaliveTimer !== null) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  private toHex(data: Uint8Array): string {
    return Array.from(data)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join(" ");
  }

  private printPrompt(): void {
    Deno.stdout.writeSync(new TextEncoder().encode(this.prompt));
  }

  private printHelp(): void {
    console.log(`
Printer REPL Commands:
  .help              Show this help
  .quit, .exit       Disconnect and exit
  .history           Show command history
  .clear             Clear screen
  .hex <bytes>       Send raw hex bytes (e.g., .hex 1b 40)
  .status            Show connection status
  .reconnect         Reconnect to printer
  .autoreconnect     Toggle auto-reconnect (currently: ${
      this.autoReconnect ? "on" : "off"
    })

Any other input is sent as a text command to the printer.
`);
  }

  private async handleCommand(input: string): Promise<boolean> {
    const trimmed = input.trim();

    if (!trimmed) {
      return true;
    }

    // Add to history
    if (this.history.length >= this.historySize) {
      this.history.shift();
    }
    this.history.push(trimmed);

    // Handle REPL commands
    if (trimmed.startsWith(".")) {
      const [cmd, ...args] = trimmed.slice(1).split(/\s+/);

      switch (cmd.toLowerCase()) {
        case "help":
        case "?":
          this.printHelp();
          break;

        case "quit":
        case "exit":
          return false;

        case "history":
          console.log("Command history:");
          this.history.forEach((h, i) => console.log(`  ${i + 1}: ${h}`));
          break;

        case "clear":
          console.clear();
          break;

        case "hex": {
          if (!this.printer.isConnected) {
            console.log("Not connected. Use .reconnect to reconnect.");
            break;
          }
          const hexStr = args.join("");
          const bytes = hexStr.match(/.{1,2}/g)?.map((b) => parseInt(b, 16));
          if (bytes && bytes.every((b) => !isNaN(b))) {
            await this.printer.sendRaw(new Uint8Array(bytes));
            console.log(`> Sent ${bytes.length} bytes`);
          } else {
            console.log("Invalid hex string");
          }
          break;
        }

        case "status":
          console.log(`Connected: ${this.printer.isConnected}`);
          console.log(`Device: ${this.printer.name ?? "N/A"}`);
          break;

        case "reconnect":
          try {
            this.stopKeepalive();
            this.printer.disconnect();
            await this.printer.connect();
            this.startKeepalive();
          } catch (err) {
            console.error(`Reconnect failed: ${err}`);
          }
          break;

        case "autoreconnect":
          this.autoReconnect = !this.autoReconnect;
          console.log(`Auto-reconnect: ${this.autoReconnect ? "on" : "off"}`);
          break;

        default:
          console.log(`Unknown command: .${cmd} (type .help for commands)`);
      }
    } else {
      // Send as text command to printer
      if (!this.printer.isConnected) {
        console.log("Not connected. Use .reconnect to reconnect.");
        return true;
      }
      await this.printer.send(trimmed);
      console.log(`> ${trimmed}`);
    }

    return true;
  }

  async start(): Promise<void> {
    console.log("Connecting to printer...");
    await this.printer.connect();
    this.startKeepalive();

    console.log("\nPrinter REPL started. Type .help for commands.\n");
    this.running = true;

    const decoder = new TextDecoder();
    const buf = new Uint8Array(1024);

    this.printPrompt();

    while (this.running) {
      const n = await Deno.stdin.read(buf);
      if (n === null) {
        break;
      }

      const input = decoder.decode(buf.subarray(0, n)).replace(/\r?\n$/, "");

      try {
        const shouldContinue = await this.handleCommand(input);
        if (!shouldContinue) {
          break;
        }
      } catch (error) {
        console.error(`Error executing "${input}": ${error}`);
      }

      if (this.running) {
        this.printPrompt();
      }
    }

    this.stop();
  }

  stop(): void {
    this.running = false;
    this.stopKeepalive();
    console.log("\nDisconnecting...");
    this.printer.disconnect();
    console.log("Goodbye!");
  }
}

export { PrinterRepl, type ReplConfig };

// --- Main ---
if (import.meta.main) {
  // Catch unhandled promise rejections
  globalThis.addEventListener("unhandledrejection", (e) => {
    e.preventDefault();
    console.error(`\nUnhandled error: ${e.reason}`);
  });

  const address = Deno.args[0];

  if (!address) {
    console.log("Usage: deno run -A printer-repl.ts <bluetooth-address>");
    console.log("Example: deno run -A printer-repl.ts aa:bb:cc:dd:ee:ff");
    Deno.exit(1);
  }

  const repl = new PrinterRepl({
    targetAddress: address,
  });

  try {
    await repl.start();
  } catch (err) {
    console.error(`Fatal error: ${err}`);
  }
  Deno.exit(0);
}
