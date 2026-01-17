/**
 * CPCL Command Builder Utility
 *
 * A TypeScript utility class that abstracts away sending CPCL commands to a Zebra printer.
 * All measurements are in millimeters (1mm = 10 units at 254 DPI).
 */

// Constants
const UNITS_PER_MM = 10; // 10 units = 1mm (254 DPI)
const DEFAULT_HORIZONTAL_RES = 200;
const DEFAULT_VERTICAL_RES = 200;
const DEFAULT_OFFSET = 0;
const DEFAULT_QUANTITY = 1;
const DEFAULT_PADDING_MM = 2; // Extra padding at the bottom of the label
const DEFAULT_MARGIN_MM = 0; // Default left margin for println
const DEFAULT_LINE_SPACING_MM = 1; // Default extra spacing between lines

// Conversion: At 200 DPI, 200 dots = 1 inch = 25.4mm
// So: 1mm = 200/25.4 ≈ 7.874 dots
const DOTS_PER_MM = 200 / 25.4; // ≈ 7.874

// Default height for println in mm
const DEFAULT_HEIGHT_MM = 3;

// Font 7 scaling: each SETMAG height unit = 3mm (measured)
// Font 7 Size 0 with SETMAG 1 1 = 3mm
// Font 7 Size 0 with SETMAG 1 2 = 6mm (same as Size 1)
// Max useful SETMAG height = 16 → max 48mm
const FONT7_MM_PER_UNIT = 3;
const MAX_SETMAG = 16;

// Font 7 base character width at SETMAG 1 ≈ 1.5mm (monospace, narrower than height)
const FONT7_CHAR_WIDTH_MM = 1.5;
const DEFAULT_LABEL_WIDTH_MM = 70; // Typical label width

interface TextOptions {
  font?: number | string;
  size?: number;
  rotation?: 0 | 90 | 180 | 270;
}

interface ScaledTextOptions {
  fontFile: string;
  xScale: number;
  yScale: number;
  rotation?: 0 | 90 | 180 | 270;
}

interface BarcodeOptions {
  type:
    | "128"
    | "39"
    | "93"
    | "UPCA"
    | "UPCE"
    | "EAN13"
    | "EAN8"
    | "CODABAR"
    | "I2OF5"
    | "QR"
    | "PDF417"
    | "DATAMATRIX";
  ratio?: number;
  barWidth?: number;
  height?: number;
  showText?: boolean;
  textFont?: number;
  textSize?: number;
  textOffset?: number;
}

interface QRCodeOptions {
  model?: 1 | 2;
  unitWidth?: number;
  errorCorrection?: "L" | "M" | "Q" | "H";
}

interface CommandElement {
  command: string;
  maxY: number; // The maximum Y position (in units) this element reaches
}

type Justification = "left" | "center" | "right";

/**
 * CPCL Command Builder
 * Builds CPCL commands with measurements in millimeters
 */
export class CPCLBuilder {
  private commands: CommandElement[] = [];
  private maxY: number = 0;
  private horizontalRes: number = DEFAULT_HORIZONTAL_RES;
  private verticalRes: number = DEFAULT_VERTICAL_RES;
  private offset: number = DEFAULT_OFFSET;
  private quantity: number = DEFAULT_QUANTITY;
  private currentJustification: Justification = "left";
  private paddingMm: number = DEFAULT_PADDING_MM;

  // Cursor tracking for println API
  private cursorY: number = 0; // Current Y position in mm
  private marginMm: number = DEFAULT_MARGIN_MM; // Left margin for println
  private lineSpacingMm: number = DEFAULT_LINE_SPACING_MM; // Extra spacing between lines
  private defaultHeightMm: number = DEFAULT_HEIGHT_MM; // Default text height in mm
  private ttfFont: string | null = null; // TrueType font name (null = use pre-scaled)
  private labelWidthMm: number = DEFAULT_LABEL_WIDTH_MM; // Label width for auto-wrap

  constructor(options?: {
    horizontalRes?: number;
    verticalRes?: number;
    offset?: number;
    quantity?: number;
    paddingMm?: number;
    marginMm?: number;
    lineSpacingMm?: number;
    defaultHeightMm?: number;
    ttfFont?: string; // e.g. "VERA.TTF" - if set, uses TrueType for exact sizing
    labelWidthMm?: number; // Label width for auto-wrap (default 70mm)
  }) {
    if (options?.horizontalRes) this.horizontalRes = options.horizontalRes;
    if (options?.verticalRes) this.verticalRes = options.verticalRes;
    if (options?.offset) this.offset = options.offset;
    if (options?.quantity) this.quantity = options.quantity;
    if (options?.paddingMm !== undefined) this.paddingMm = options.paddingMm;
    if (options?.marginMm !== undefined) this.marginMm = options.marginMm;
    if (options?.lineSpacingMm !== undefined) {
      this.lineSpacingMm = options.lineSpacingMm;
    }
    if (options?.defaultHeightMm !== undefined) {
      this.defaultHeightMm = options.defaultHeightMm;
    }
    if (options?.ttfFont !== undefined) {
      this.ttfFont = options.ttfFont;
    }
    if (options?.labelWidthMm !== undefined) {
      this.labelWidthMm = options.labelWidthMm;
    }
  }

  /**
   * Convert millimeters to printer units (10 units = 1mm)
   */
  private mmToUnits(mm: number): number {
    return Math.round(mm * UNITS_PER_MM);
  }

  /**
   * Add a command to the list and track the maximum Y position
   */
  private addCommand(command: string, maxY: number): void {
    this.commands.push({ command, maxY });
    if (maxY > this.maxY) {
      this.maxY = maxY;
    }
  }

  /**
   * Set the label quantity
   */
  setQuantity(quantity: number): this {
    this.quantity = quantity;
    return this;
  }

  /**
   * Set the horizontal offset in millimeters
   */
  setOffset(offsetMm: number): this {
    this.offset = this.mmToUnits(offsetMm);
    return this;
  }

  /**
   * Set bottom padding in millimeters
   */
  setPadding(paddingMm: number): this {
    this.paddingMm = paddingMm;
    return this;
  }

  /**
   * Set left margin for println (in millimeters)
   */
  setMargin(marginMm: number): this {
    this.marginMm = marginMm;
    return this;
  }

  /**
   * Set line spacing for println (in millimeters)
   */
  setLineSpacing(lineSpacingMm: number): this {
    this.lineSpacingMm = lineSpacingMm;
    return this;
  }

  /**
   * Set default text height for println (in mm)
   */
  setDefaultHeight(heightMm: number): this {
    this.defaultHeightMm = heightMm;
    return this;
  }

  /**
   * Set TrueType font for exact sizing (e.g. "VERA.TTF")
   * If not set, uses pre-scaled fonts with closest size match
   */
  setTTFFont(fontName: string | null): this {
    this.ttfFont = fontName;
    return this;
  }

  /**
   * Set label width for auto-wrap calculation (in millimeters)
   */
  setLabelWidth(widthMm: number): this {
    this.labelWidthMm = widthMm;
    return this;
  }

  /**
   * Convert mm to dots for TrueType fonts (at current DPI)
   */
  private mmToDots(mm: number): number {
    return Math.round(mm * DOTS_PER_MM);
  }

  /**
   * Word-wrap text to fit within label width, breaking words when needed
   * @param text - Text to wrap
   * @param maxChars - Maximum characters per line
   * @returns Array of lines
   */
  private wrapText(text: string, maxChars: number): string[] {
    if (text.length <= maxChars) {
      return [text];
    }

    const lines: string[] = [];
    const words = text.split(" ");
    let currentLine = "";

    for (const word of words) {
      if (currentLine === "") {
        // Start of a new line
        if (word.length <= maxChars) {
          currentLine = word;
        } else {
          // Word is too long, break it
          for (let i = 0; i < word.length; i += maxChars) {
            const chunk = word.slice(i, i + maxChars);
            if (i + maxChars < word.length) {
              lines.push(chunk);
            } else {
              currentLine = chunk;
            }
          }
        }
      } else if (currentLine.length + 1 + word.length <= maxChars) {
        // Word fits on current line
        currentLine += " " + word;
      } else {
        // Word doesn't fit - fill remaining space by breaking the word
        const spaceLeft = maxChars - currentLine.length - 1; // -1 for space

        if (spaceLeft >= 2 && word.length > spaceLeft) {
          // Break the word: put part on current line, rest on next
          currentLine += " " + word.slice(0, spaceLeft);
          lines.push(currentLine);

          // Handle the remainder of the word
          let remainder = word.slice(spaceLeft);
          while (remainder.length > maxChars) {
            lines.push(remainder.slice(0, maxChars));
            remainder = remainder.slice(maxChars);
          }
          currentLine = remainder;
        } else {
          // Not enough space to break, push current line and start new
          lines.push(currentLine);
          if (word.length <= maxChars) {
            currentLine = word;
          } else {
            // Word itself is too long, break it
            for (let i = 0; i < word.length; i += maxChars) {
              const chunk = word.slice(i, i + maxChars);
              if (i + maxChars < word.length) {
                lines.push(chunk);
              } else {
                currentLine = chunk;
              }
            }
          }
        }
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }

    return lines;
  }

  /**
   * Print a line of text at current cursor position and advance cursor
   * Text is automatically wrapped if it exceeds label width
   * @param data - Text content
   * @param heightMm - Text height in mm (uses default if not specified)
   */
  println(data: string, heightMm?: number): this {
    const height = heightMm ?? this.defaultHeightMm;
    const x = this.mmToUnits(this.marginMm);

    if (this.ttfFont) {
      // TrueType font: exact sizing with XScale/YScale in dots
      const dots = this.mmToDots(height);
      const y = this.mmToUnits(this.cursorY);
      const cmd = `TEXT ${this.ttfFont} ${dots} ${dots} ${x} ${y} ${data}`;
      this.addCommand(cmd, y + this.mmToUnits(height));
      this.cursorY += height + this.lineSpacingMm;
    } else {
      // Pre-scaled Font 7 with SETMAG for scaling
      // Each SETMAG height unit = 3mm for Font 7
      const setmag = Math.max(
        1,
        Math.min(MAX_SETMAG, Math.round(height / FONT7_MM_PER_UNIT)),
      );
      const actualHeight = setmag * FONT7_MM_PER_UNIT;

      // Calculate max characters that fit on a line
      const availableWidthMm = this.labelWidthMm - this.marginMm;
      const charWidthMm = setmag * FONT7_CHAR_WIDTH_MM;
      const maxChars = Math.floor(availableWidthMm / charWidthMm);

      // Wrap text into lines
      const lines = this.wrapText(data, maxChars);

      // Print each line
      for (const line of lines) {
        const y = this.mmToUnits(this.cursorY);
        this.addCommand(`SETMAG ${setmag} ${setmag}`, y);
        this.addCommand(
          `TEXT 7 0 ${x} ${y} ${line}`,
          y + this.mmToUnits(actualHeight),
        );
        this.addCommand("SETMAG 0 0", y + this.mmToUnits(actualHeight));
        this.cursorY += actualHeight + this.lineSpacingMm;
      }
    }

    return this;
  }

  /**
   * Add an empty line (vertical space)
   * @param heightMm - Height in mm (defaults to default height + line spacing)
   */
  newLine(heightMm?: number): this {
    const height = heightMm ?? (this.defaultHeightMm + this.lineSpacingMm);
    this.cursorY += height;
    // Update maxY to account for empty space
    const y = this.mmToUnits(this.cursorY);
    if (y > this.maxY) {
      this.maxY = y;
    }
    return this;
  }

  /**
   * Get current cursor Y position in mm
   */
  getCursorY(): number {
    return this.cursorY;
  }

  /**
   * Set cursor Y position in mm (for manual positioning)
   */
  setCursorY(yMm: number): this {
    this.cursorY = yMm;
    return this;
  }

  /**
   * Set text justification for subsequent commands
   */
  justify(justification: Justification): this {
    this.currentJustification = justification;
    const justCmd = justification === "left"
      ? "LEFT"
      : justification === "center"
      ? "CENTER"
      : "RIGHT";
    this.addCommand(justCmd, this.maxY);
    return this;
  }

  /**
   * Set text justification with a range (for center/right alignment boundaries)
   */
  justifyWithRange(justification: Justification, rangeMm: number): this {
    this.currentJustification = justification;
    const range = this.mmToUnits(rangeMm);
    const justCmd = justification === "left"
      ? `LEFT ${range}`
      : justification === "center"
      ? `CENTER ${range}`
      : `RIGHT ${range}`;
    this.addCommand(justCmd, this.maxY);
    return this;
  }

  /**
   * Add text at the specified position
   * @param xMm - X position in millimeters
   * @param yMm - Y position in millimeters
   * @param data - Text content
   * @param options - Text formatting options
   */
  text(xMm: number, yMm: number, data: string, options?: TextOptions): this {
    const x = this.mmToUnits(xMm);
    const y = this.mmToUnits(yMm);
    const font = options?.font ?? 7;
    const size = options?.size ?? 0;
    const rotation = options?.rotation ?? 0;

    // Calculate approximate text height based on font
    // Font heights in units (scaled for 254 DPI / 10 units per mm)
    const fontHeights: Record<number, Record<number, number>> = {
      0: { 0: 15, 1: 30, 2: 15, 3: 30, 4: 45, 5: 30, 6: 45 },
      1: { 0: 10 },
      2: { 0: 15, 1: 30 },
      4: { 0: 35, 1: 70, 2: 35, 3: 70, 4: 105, 5: 70, 6: 105, 7: 140 },
      5: { 0: 45, 1: 90, 2: 90, 3: 180 },
      6: { 0: 40 },
      7: { 0: 30, 1: 60 },
    };

    const fontNum = typeof font === "number" ? font : 7;
    const textHeight = fontHeights[fontNum]?.[size] ?? 30;
    const maxY = y + textHeight;

    const textCmd = rotation === 0
      ? "TEXT"
      : rotation === 90
      ? "TEXT90"
      : rotation === 180
      ? "TEXT180"
      : "TEXT270";

    this.addCommand(`${textCmd} ${font} ${size} ${x} ${y} ${data}`, maxY);
    return this;
  }

  /**
   * Add scaled text using a TrueType font
   * @param xMm - X position in millimeters
   * @param yMm - Y position in millimeters
   * @param data - Text content
   * @param options - Scaled text options including font file and scale
   */
  scaledText(
    xMm: number,
    yMm: number,
    data: string,
    options: ScaledTextOptions,
  ): this {
    const x = this.mmToUnits(xMm);
    const y = this.mmToUnits(yMm);
    const rotation = options.rotation ?? 0;

    // Approximate height based on yScale (points to units conversion, roughly 1 point = 3.53 units at 254 DPI)
    const textHeight = Math.round(options.yScale * 3.53);
    const maxY = y + textHeight;

    const textCmd = rotation === 0
      ? "SCALE-TEXT"
      : rotation === 90
      ? "VSCALE-TEXT"
      : "SCALE-TEXT";

    this.addCommand(
      `${textCmd} ${options.fontFile} ${options.xScale} ${options.yScale} ${x} ${y} ${data}`,
      maxY,
    );
    return this;
  }

  /**
   * Add multi-line text
   * @param xMm - X position in millimeters
   * @param yMm - Y position in millimeters
   * @param lines - Array of text lines
   * @param lineSpacingMm - Spacing between lines in millimeters
   * @param options - Text formatting options
   */
  multilineText(
    xMm: number,
    yMm: number,
    lines: string[],
    lineSpacingMm: number,
    options?: TextOptions,
  ): this {
    const x = this.mmToUnits(xMm);
    const y = this.mmToUnits(yMm);
    const lineSpacing = this.mmToUnits(lineSpacingMm);
    const font = options?.font ?? 7;
    const size = options?.size ?? 0;

    const totalHeight = y + lines.length * lineSpacing;

    this.addCommand(
      `MULTILINE ${lineSpacing} TEXT ${font} ${size} ${x} ${y}`,
      totalHeight,
    );
    for (const line of lines) {
      this.addCommand(line, totalHeight);
    }
    this.addCommand("ENDML", totalHeight);

    return this;
  }

  /**
   * Draw a box/rectangle
   * @param xMm - X position in millimeters
   * @param yMm - Y position in millimeters
   * @param widthMm - Width in millimeters
   * @param heightMm - Height in millimeters
   * @param thicknessMm - Line thickness in millimeters
   */
  box(
    xMm: number,
    yMm: number,
    widthMm: number,
    heightMm: number,
    thicknessMm: number,
  ): this {
    const x = this.mmToUnits(xMm);
    const y = this.mmToUnits(yMm);
    const endX = x + this.mmToUnits(widthMm);
    const endY = y + this.mmToUnits(heightMm);
    const thickness = Math.max(0, this.mmToUnits(thicknessMm) - 1); // Thickness 0 = 1 dot

    this.addCommand(`BOX ${x} ${y} ${endX} ${endY} ${thickness}`, endY);
    return this;
  }

  /**
   * Draw a line
   * @param x1Mm - Start X position in millimeters
   * @param y1Mm - Start Y position in millimeters
   * @param x2Mm - End X position in millimeters
   * @param y2Mm - End Y position in millimeters
   * @param thicknessMm - Line thickness in millimeters
   */
  line(
    x1Mm: number,
    y1Mm: number,
    x2Mm: number,
    y2Mm: number,
    thicknessMm: number,
  ): this {
    const x1 = this.mmToUnits(x1Mm);
    const y1 = this.mmToUnits(y1Mm);
    const x2 = this.mmToUnits(x2Mm);
    const y2 = this.mmToUnits(y2Mm);
    const thickness = Math.max(0, this.mmToUnits(thicknessMm) - 1);

    const maxY = Math.max(y1, y2) + thickness;

    this.addCommand(`LINE ${x1} ${y1} ${x2} ${y2} ${thickness}`, maxY);
    return this;
  }

  /**
   * Add a 1D barcode
   * @param xMm - X position in millimeters
   * @param yMm - Y position in millimeters
   * @param data - Barcode data
   * @param options - Barcode options
   */
  barcode(
    xMm: number,
    yMm: number,
    data: string,
    options: BarcodeOptions,
  ): this {
    const x = this.mmToUnits(xMm);
    const y = this.mmToUnits(yMm);
    const ratio = options.ratio ?? 2;
    const barWidth = options.barWidth ?? 2;
    const height = options.height ? this.mmToUnits(options.height) : 50;

    // Add barcode text command if requested
    if (options.showText) {
      const textFont = options.textFont ?? 7;
      const textSize = options.textSize ?? 0;
      const textOffset = options.textOffset ?? 5;
      this.addCommand(
        `BARCODE-TEXT ${textFont} ${textSize} ${textOffset}`,
        this.maxY,
      );
    }

    const maxY = y + height + (options.showText ? 30 : 0);

    this.addCommand(
      `BARCODE ${options.type} ${ratio} ${barWidth} ${height} ${x} ${y} ${data}`,
      maxY,
    );

    // Turn off barcode text for subsequent barcodes
    if (options.showText) {
      this.addCommand("BARCODE-TEXT OFF", maxY);
    }

    return this;
  }

  /**
   * Add a QR code
   * @param xMm - X position in millimeters
   * @param yMm - Y position in millimeters
   * @param data - QR code data
   * @param options - QR code options
   */
  qrCode(
    xMm: number,
    yMm: number,
    data: string,
    options?: QRCodeOptions,
  ): this {
    const x = this.mmToUnits(xMm);
    const y = this.mmToUnits(yMm);
    const model = options?.model ?? 2;
    const unitWidth = options?.unitWidth ?? 6;
    const errorCorrection = options?.errorCorrection ?? "M";

    // Estimate QR code size (rough approximation)
    const estimatedModules = Math.ceil(data.length / 10) + 21; // Very rough estimate
    const qrSize = estimatedModules * unitWidth;
    const maxY = y + qrSize;

    this.addCommand(`BARCODE QR ${x} ${y} M ${model} U ${unitWidth}`, maxY);
    this.addCommand(`${errorCorrection},${data}`, maxY);
    this.addCommand("ENDQR", maxY);

    return this;
  }

  /**
   * Add a Data Matrix barcode
   * @param xMm - X position in millimeters
   * @param yMm - Y position in millimeters
   * @param data - Data Matrix data
   * @param scale - Scale factor (default: 4)
   */
  dataMatrix(xMm: number, yMm: number, data: string, scale: number = 4): this {
    const x = this.mmToUnits(xMm);
    const y = this.mmToUnits(yMm);

    // Estimate Data Matrix size
    const estimatedSize = Math.ceil(Math.sqrt(data.length) * 2 + 10) * scale;
    const maxY = y + estimatedSize;

    this.addCommand(`BARCODE DATAMATRIX ${x} ${y} H ${scale} S 200`, maxY);
    this.addCommand(data, maxY);
    this.addCommand("ENDDATAMATRIX", maxY);

    return this;
  }

  /**
   * Add a PDF417 barcode
   * @param xMm - X position in millimeters
   * @param yMm - Y position in millimeters
   * @param data - PDF417 data
   * @param xDot - X dot size (default: 2)
   * @param yDot - Y dot size (default: 6)
   */
  pdf417(
    xMm: number,
    yMm: number,
    data: string,
    xDot: number = 2,
    yDot: number = 6,
  ): this {
    const x = this.mmToUnits(xMm);
    const y = this.mmToUnits(yMm);

    // Estimate PDF417 size
    const estimatedHeight = Math.ceil(data.length / 10) * yDot * 3;
    const maxY = y + estimatedHeight;

    this.addCommand(`BARCODE PDF-417 ${x} ${y} XD ${xDot} YD ${yDot}`, maxY);
    this.addCommand(data, maxY);
    this.addCommand("ENDPDF", maxY);

    return this;
  }

  /**
   * Add a graphic/image from a PCX file stored on the printer
   * @param xMm - X position in millimeters
   * @param yMm - Y position in millimeters
   * @param filename - PCX filename on the printer
   */
  image(xMm: number, yMm: number, filename: string): this {
    const x = this.mmToUnits(xMm);
    const y = this.mmToUnits(yMm);

    // Can't accurately determine image size without the actual file
    // Assume a reasonable default
    const maxY = y + 100;

    this.addCommand(`PCX ${x} ${y} !<${filename}>`, maxY);
    return this;
  }

  /**
   * Add a magnified graphic/image from a PCX file
   * @param xMm - X position in millimeters
   * @param yMm - Y position in millimeters
   * @param filename - PCX filename on the printer
   * @param xMag - X magnification
   * @param yMag - Y magnification
   */
  imageMagnified(
    xMm: number,
    yMm: number,
    filename: string,
    xMag: number,
    yMag: number,
  ): this {
    const x = this.mmToUnits(xMm);
    const y = this.mmToUnits(yMm);

    const maxY = y + 100 * yMag;

    this.addCommand(`PCXMAG ${xMag} ${yMag} ${x} ${y} !<${filename}>`, maxY);
    return this;
  }

  /**
   * Set contrast level (0-3)
   */
  setContrast(level: 0 | 1 | 2 | 3): this {
    this.addCommand(`CONTRAST ${level}`, this.maxY);
    return this;
  }

  /**
   * Set tone/darkness (0-100, default is 50)
   */
  setTone(value: number): this {
    const clampedValue = Math.max(0, Math.min(100, value));
    this.addCommand(`TONE ${clampedValue}`, this.maxY);
    return this;
  }

  /**
   * Set page width in millimeters
   */
  setPageWidth(widthMm: number): this {
    const width = this.mmToUnits(widthMm);
    this.addCommand(`PAGE-WIDTH ${width}`, this.maxY);
    return this;
  }

  /**
   * Set text magnification
   * @param xMag - X magnification (1-16)
   * @param yMag - Y magnification (1-16)
   */
  setMagnification(xMag: number, yMag: number): this {
    this.addCommand(`SETMAG ${xMag} ${yMag}`, this.maxY);
    return this;
  }

  /**
   * Reset text magnification to normal
   */
  resetMagnification(): this {
    this.addCommand("SETMAG 0 0", this.maxY);
    return this;
  }

  /**
   * Set character spacing
   * @param spacingMm - Spacing in millimeters
   */
  setCharacterSpacing(spacingMm: number): this {
    const spacing = this.mmToUnits(spacingMm);
    this.addCommand(`SETSP ${spacing}`, this.maxY);
    return this;
  }

  /**
   * Set text boldness (0-5, 0 = off)
   */
  setBold(level: 0 | 1 | 2 | 3 | 4 | 5): this {
    this.addCommand(`SETBOLD ${level}`, this.maxY);
    return this;
  }

  /**
   * Add an inverse (white on black) line
   * @param xMm - X position in millimeters
   * @param yMm - Y position in millimeters
   * @param widthMm - Width in millimeters
   * @param heightMm - Height in millimeters
   */
  inverseLine(
    xMm: number,
    yMm: number,
    widthMm: number,
    heightMm: number,
  ): this {
    const x = this.mmToUnits(xMm);
    const y = this.mmToUnits(yMm);
    const endX = x + this.mmToUnits(widthMm);
    const endY = y + this.mmToUnits(heightMm);

    this.addCommand(`INVERSE-LINE ${x} ${y} ${endX} ${endY}`, endY);
    return this;
  }

  /**
   * Add a raw CPCL command (for advanced usage)
   * @param command - Raw CPCL command string
   * @param estimatedMaxYMm - Estimated maximum Y position in millimeters
   */
  rawCommand(command: string, estimatedMaxYMm?: number): this {
    const maxY = estimatedMaxYMm ? this.mmToUnits(estimatedMaxYMm) : this.maxY;
    this.addCommand(command, maxY);
    return this;
  }

  /**
   * Get the calculated label height in millimeters
   */
  getCalculatedHeightMm(): number {
    return (this.maxY + this.mmToUnits(this.paddingMm)) / UNITS_PER_MM;
  }

  /**
   * Get the calculated label height in units
   */
  getCalculatedHeightUnits(): number {
    return this.maxY + this.mmToUnits(this.paddingMm);
  }

  /**
   * Build and return the array of CPCL commands
   * Each command is a string that should be sent followed by CRLF
   */
  build(): string[] {
    const result: string[] = [];

    // Calculate final label height with padding
    const labelHeight = this.maxY + this.mmToUnits(this.paddingMm);

    // Start with the label session header
    // Format: ! [Offset] [Horizontal Res.] [Vertical Res.] [Height] [Quantity]
    result.push(
      `! ${this.offset} ${this.horizontalRes} ${this.verticalRes} ${labelHeight} ${this.quantity}`,
    );

    // Add all the commands
    for (const cmd of this.commands) {
      result.push(cmd.command);
    }

    // End with PRINT command
    result.push("PRINT");

    return result;
  }

  /**
   * Build and return a single string with all commands joined by CRLF
   */
  buildString(): string {
    return this.build().join("\r\n") + "\r\n";
  }

  /**
   * Reset the builder for reuse
   */
  reset(): this {
    this.commands = [];
    this.maxY = 0;
    this.cursorY = 0;
    this.currentJustification = "left";
    return this;
  }
}

export function createCPCLBuilder(options?: {
  horizontalRes?: number;
  verticalRes?: number;
  offset?: number;
  quantity?: number;
  paddingMm?: number;
  marginMm?: number;
  lineSpacingMm?: number;
  defaultHeightMm?: number;
  ttfFont?: string;
  labelWidthMm?: number;
}): CPCLBuilder {
  return new CPCLBuilder(options);
}

export default CPCLBuilder;
