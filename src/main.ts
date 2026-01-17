import "@std/dotenv/load";
import { BluetoothPrinter } from "./bluetooth-printer.ts";
import CPCLBuilder from "./cpl-builder.ts";

async function main(): Promise<void> {
  const printerMac = Deno.env.get("PRINTER_MAC");
  if (!printerMac) {
    console.error("PRINTER_MAC not set in .env file");
    Deno.exit(1);
  }

  const printer = new BluetoothPrinter({
    targetAddress: printerMac,
  });

  printer.onData = (_data, text) => {
    console.log("Received:", text.trim());
  };

  try {
    await printer.connect();

    const issues = [
      {
        id: 42,
        title: "Add WebBluetooth support for Linux",
        status: "open",
        priority: "high",
      },
      {
        id: 38,
        title: "Connection timeout on scan",
        status: "open",
        priority: "medium",
      },
      {
        id: 35,
        title: "Memory leak in GATT disconnect",
        status: "closed",
        priority: "high",
      },
      {
        id: 31,
        title: "Add TypeScript strict mode",
        status: "open",
        priority: "low",
      },
      {
        id: 28,
        title: "Documentation for examples",
        status: "open",
        priority: "medium",
      },
    ];

    const repoName = "blabla";
    const printDate = new Date().toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    const printTime = new Date().toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
    });

    const labelWidth = 110;
    const margin = 3;
    const lineEnd = labelWidth - margin;

    const builder = new CPCLBuilder({
      marginMm: margin,
      lineSpacingMm: 1,
      defaultHeightMm: 3,
      labelWidthMm: labelWidth,
    });

    // === HEADER ===
    builder.println("GIT ISSUES", 12);
    builder.println(repoName, 6);
    builder.line(
      margin,
      builder.getCursorY(),
      lineEnd,
      builder.getCursorY(),
      0.5,
    );
    builder.newLine(2);

    // === STATS SUMMARY ===
    const openCount = issues.filter((i) => i.status === "open").length;
    const closedCount = issues.filter((i) => i.status === "closed").length;
    const highPriority = issues.filter((i) => i.priority === "high").length;

    builder.println(
      `Open: ${openCount} Closed: ${closedCount} High Priority: ${highPriority}`,
      6,
    );
    builder.newLine(2);

    // === TABLE HEADER ===
    builder.line(
      margin,
      builder.getCursorY(),
      lineEnd,
      builder.getCursorY(),
      0.3,
    );
    builder.newLine(1);
    builder.println("ID     STATUS    TITLE", 6);
    builder.line(
      margin,
      builder.getCursorY(),
      lineEnd,
      builder.getCursorY(),
      0.3,
    );
    builder.newLine(1);

    // === TABLE ROWS ===
    for (const issue of issues) {
      const statusIcon = issue.status === "open" ? "[OPEN]" : "[DONE]";
      const idStr = `#${issue.id}`.padEnd(6);
      const statusStr = statusIcon.padEnd(9);

      builder.println(`${idStr} ${statusStr} ${issue.title}`, 6);
    }

    // === FOOTER LINE ===
    builder.newLine(1);
    builder.line(
      margin,
      builder.getCursorY(),
      lineEnd,
      builder.getCursorY(),
      0.3,
    );
    builder.newLine(3);

    // === QR CODE to repo ===
    builder.println("Scan for repo:", 4);
    builder.qrCode(
      35,
      builder.getCursorY() + 2,
      `https://github.com/${repoName}`,
      {
        unitWidth: 5,
        errorCorrection: "M",
      },
    );
    builder.setCursorY(builder.getCursorY() + 32); // Move past QR code

    // === TIMESTAMP ===
    builder.newLine(2);
    builder.line(
      margin,
      builder.getCursorY(),
      lineEnd,
      builder.getCursorY(),
      0.3,
    );
    builder.newLine(1);
    builder.println(`Printed: ${printDate} at ${printTime}`, 4);
    builder.newLine(3);

    const commands = builder.build();

    for (const cmd of commands) {
      await printer.send(cmd);
    }

    printer.disconnect();
  } catch (error) {
    console.error("Error:", error);
  }

  Deno.exit(0);
}

if (import.meta.main) {
  main();
}
