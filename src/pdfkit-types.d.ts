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
  };
}

// svg-to-pdfkit has no types
declare module "svg-to-pdfkit" {
  function SVGtoPDF(
    doc: PDFKit.PDFDocument,
    svg: string,
    x: number,
    y: number,
    options?: {
      width?: number;
      height?: number;
      preserveAspectRatio?: string;
      // the name of the font to use, and whether to synthesize its faces
      fontCallback?: (
        family: string,
        bold: boolean,
        italic: boolean,
        faux: { fauxBold: boolean; fauxItalic: boolean },
      ) => string;
      // the source of an image element, which pdfkit opens
      imageCallback?: (link: string) => string | Uint8Array;
    },
  ): void;
  export = SVGtoPDF;
}
