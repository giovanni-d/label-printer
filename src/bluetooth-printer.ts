import { Bluetooth } from "webbluetooth";

// TODO: clean up types
// deno-lint-ignore no-explicit-any
type BluetoothDevice = any;
// deno-lint-ignore no-explicit-any
type BluetoothRemoteGATTServer = any;
// deno-lint-ignore no-explicit-any
type BluetoothRemoteGATTService = any;
// deno-lint-ignore no-explicit-any
type BluetoothRemoteGATTCharacteristic = any;

const PRINTER_SERVICE_UUID = "0000fff0-0000-1000-8000-00805f9b34fb";
const PRINTER_WRITE_CHAR_UUID = "0000fff2-0000-1000-8000-00805f9b34fb";
const PRINTER_NOTIFY_CHAR_UUID = "0000fff1-0000-1000-8000-00805f9b34fb";
const SERIAL_SERVICE_UUID = "49535343-fe7d-4ae5-8fa9-9fafd205e455";
const SERIAL_WRITE_CHAR_UUID = "49535343-8841-43f4-a8d4-ecbe34729bb3";
const SERIAL_NOTIFY_CHAR_UUID = "49535343-1e4d-4bd9-ba61-23c647249616";

interface PrinterConfig {
  targetAddress: string;
  scanTime?: number;
  chunkSize?: number;
}

class BluetoothPrinter {
  private device: BluetoothDevice | null = null;
  private server: BluetoothRemoteGATTServer | null = null;
  private writeChar: BluetoothRemoteGATTCharacteristic | null = null;
  private notifyChar: BluetoothRemoteGATTCharacteristic | null = null;
  private bluetooth: InstanceType<typeof Bluetooth>;

  targetAddress: string;
  chunkSize: number;

  onData: (data: Uint8Array, text: string) => void = () => {};
  onDisconnect: () => void = () => {};

  constructor(config: PrinterConfig) {
    this.targetAddress = config.targetAddress;
    this.chunkSize = config.chunkSize ?? 20;

    this.bluetooth = new Bluetooth({
      deviceFound: (device: BluetoothDevice) => {
        if (device.id?.toLowerCase() === this.targetAddress.toLowerCase()) {
          console.log("Target device found!");
          return true;
        }
        return false;
      },
      scanTime: config.scanTime ?? 10,
    });
  }

  get isConnected(): boolean {
    return this.server?.connected ?? false;
  }

  get name(): string | null {
    return this.device?.name ?? null;
  }

  async connect(): Promise<void> {
    if (this.isConnected) {
      console.log(`Already connected to ${this.name}`);
      return;
    }

    console.log(`Scanning for ${this.targetAddress}...`);

    this.device = await this.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: [PRINTER_SERVICE_UUID, SERIAL_SERVICE_UUID],
    });

    if (!this.device.gatt) {
      throw new Error("GATT not available");
    }

    console.log("Connecting to GATT server...");
    this.server = await this.device.gatt.connect();

    this.device.addEventListener("gattserverdisconnected", () => {
      console.log("\nConnection lost.");
      this.server = null;
      this.writeChar = null;
      this.notifyChar = null;
      this.onDisconnect();
    });

    let service: BluetoothRemoteGATTService;
    try {
      service = await this.server.getPrimaryService(PRINTER_SERVICE_UUID);
      this.writeChar = await service.getCharacteristic(PRINTER_WRITE_CHAR_UUID);
      this.notifyChar = await service.getCharacteristic(
        PRINTER_NOTIFY_CHAR_UUID,
      );
      console.log("Using FFF0 service");
    } catch {
      console.log("Trying ISSC serial service...");
      service = await this.server.getPrimaryService(SERIAL_SERVICE_UUID);
      this.writeChar = await service.getCharacteristic(SERIAL_WRITE_CHAR_UUID);
      this.notifyChar = await service.getCharacteristic(
        SERIAL_NOTIFY_CHAR_UUID,
      );
      console.log("Using ISSC serial service");
    }

    if (this.notifyChar) {
      this.notifyChar.addEventListener(
        "characteristicvaluechanged",
        (event: { target: { value: DataView } }) => {
          const value = event.target.value;
          const data = new Uint8Array(value.buffer);
          const text = new TextDecoder().decode(data);
          this.onData(data, text);
        },
      );
      await this.notifyChar.startNotifications();
    }

    console.log(`Connected to ${this.name}`);
  }

  disconnect(): void {
    if (this.server) {
      try {
        this.server.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.device = null;
      this.server = null;
      this.writeChar = null;
    }
  }

  /** Ping to keep connection alive by reading characteristic */
  async ping(): Promise<boolean> {
    if (!this.notifyChar || !this.server?.connected) {
      return false;
    }
    try {
      await this.notifyChar.readValue();
      return true;
    } catch {
      return false;
    }
  }

  /** Send raw bytes */
  async sendRaw(data: Uint8Array): Promise<void> {
    if (!this.writeChar) {
      throw new Error("Not connected");
    }
    for (let i = 0; i < data.length; i += this.chunkSize) {
      const chunk = data.slice(i, i + this.chunkSize);
      await this.writeChar.writeValue(chunk);
    }
  }

  /** Send text command (auto-appends CRLF if missing) */
  async send(text: string): Promise<void> {
    if (!text.endsWith("\r\n")) {
      text += "\r\n";
    }
    await this.sendRaw(new TextEncoder().encode(text));
  }
}

export { BluetoothPrinter, type PrinterConfig };
