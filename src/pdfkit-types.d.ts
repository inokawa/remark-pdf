// Declarations added in pdfkit 0.20 that @types/pdfkit doesn't cover yet.
declare module "pdfkit/standard-fonts/*" {
  const font: { readonly name: string; readonly descender: number };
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
}

declare namespace PDFKit {
  interface PDFStructureElement {
    readonly dictionary: { readonly data: Record<string, unknown> };
  }
}

declare namespace PDFKit.Mixins {
  interface TextOptions {
    decorationThickness?: number;
    underlineOffset?: number;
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
    readonly descent: number;
    readonly underlinePosition: number;
    readonly underlineThickness: number;
  };
}
