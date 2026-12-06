// Web Serial transport. Chrome/Edge 117+ can open a paired Bluetooth Classic
// device's RFCOMM (Serial Port Profile) channel directly, so no OS serial
// port or driver is needed.

const SPP_UUID = '00001101-0000-1000-8000-00805f9b34fb';

export const serialSupported = () =>
  typeof navigator !== 'undefined' && 'serial' in navigator && typeof navigator.serial.requestPort === 'function';

export class SerialTransport {
  constructor(port) {
    this.port = port;
    this.buffer = new Uint8Array(0);
    this.reading = false;
    this.onDisconnect = null;
  }

  static async choose() {
    let port;
    try {
      port = await navigator.serial.requestPort({ allowedBluetoothServiceClassIds: [SPP_UUID] });
    } catch (e) {
      if (e.name === 'NotFoundError' || e.name === 'AbortError') throw e; // user cancelled
      port = await navigator.serial.requestPort(); // older Chrome without the option
    }
    return new SerialTransport(port);
  }

  // Ports this site was already granted, so we can reconnect without a picker.
  static async previouslyGranted() {
    if (!serialSupported()) return [];
    return (await navigator.serial.getPorts()).map((p) => new SerialTransport(p));
  }

  get info() {
    const i = this.port.getInfo ? this.port.getInfo() : {};
    return i.bluetoothServiceClassId ? 'Bluetooth' : i.usbVendorId ? 'USB serial' : 'Serial port';
  }

  async open() {
    await this.port.open({ baudRate: 9600, bufferSize: 4096 });
    // Some SPP devices, the Cube included, stay silent until DTR/RTS are set.
    try { await this.port.setSignals({ dataTerminalReady: true, requestToSend: true }); } catch {}
    this.writer = this.port.writable.getWriter();
    this.pump();
  }

  // One long-lived reader that appends everything to this.buffer.
  async pump() {
    this.reading = true;
    try {
      this.reader = this.port.readable.getReader();
      while (this.reading) {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (value?.length) {
          const b = new Uint8Array(this.buffer.length + value.length);
          b.set(this.buffer);
          b.set(value, this.buffer.length);
          this.buffer = b;
        }
      }
    } catch (e) {
      if (this.reading && this.onDisconnect) this.onDisconnect(e);
    } finally {
      this.reading = false;
      try { this.reader?.releaseLock(); } catch {}
    }
  }

  async write(bytes) {
    await this.writer.write(bytes);
  }

  async read(n, timeoutMs = 2000) {
    const end = Date.now() + timeoutMs;
    while (this.buffer.length < n && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
    const out = this.buffer.slice(0, n);
    this.buffer = this.buffer.slice(out.length);
    return out;
  }

  async clearInput() {
    this.buffer = new Uint8Array(0);
  }

  async close() {
    this.reading = false;
    try { await this.reader?.cancel(); } catch {}
    try { this.writer?.releaseLock(); } catch {}
    try { await this.port.close(); } catch {}
  }
}
