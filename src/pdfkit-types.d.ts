// Declarations added in pdfkit 0.20 that @types/pdfkit doesn't cover yet.
declare module "pdfkit/standard-fonts/*" {
  const font: {
    readonly name: string;
    readonly descender: number;
    readonly xHeight: number;
  };
  export default font;
}

declare module "pdfkit/output" {
  export function toBytes(
    doc: PDFKit.PDFDocument,
  ): Promise<Uint8Array<ArrayBuffer>>;
}

declare namespace PDFKit {
  interface PDFDocumentOptions {
    objectStreams?: boolean;
  }
  interface PDFOutline {
    addItem(
      title: string,
      options?: {
        expanded?: boolean;
        fit?: boolean;
        top?: number;
        left?: number;
      },
    ): PDFOutline;
  }
  interface PDFDocument {
    addPageLabel(
      pageIndex: number,
      options: { style: "decimal" | "lowerRoman" },
    ): this;
  }
  interface PDFStructureElement {
    readonly dictionary: { readonly data: Record<string, unknown> };
  }
}

declare namespace PDFKit.Mixins {
  interface PDFAttachmentOptions {
    relationship?: "Supplement";
  }
  interface PDFAttachment {
    file(src: Uint8Array, options?: PDFAttachmentOptions): PDFKitReference;
  }
  interface TextOptions {
    horizontalScaling?: number;
  }
  interface AnnotationOption {
    structParent?: PDFKit.PDFStructureElement;
  }
  interface StructureElementOptions {
    scope?: "Row" | "Column" | "Both";
    bbox?: [left: number, top: number, right: number, bottom: number];
    placement?: "Block" | "Inline";
  }
}

// fontkit 3 has no types
declare module "fontkit" {
  export function create(data: Uint8Array): {
    readonly unitsPerEm: number;
    readonly ascent: number;
    readonly descent: number;
    readonly underlinePosition: number;
    readonly underlineThickness: number;
    readonly "OS/2"?: { readonly yStrikeoutPosition: number };
    hasGlyphForCodePoint(codePoint: number): boolean;
  };
}
