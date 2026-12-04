export const BLOCK_CLASS = "remark-pdf-block";
export const INLINE_CODE_CLASS = "remark-pdf-inline-code";
export const TASK_CHECKBOX_CLASS = "remark-pdf-task-checkbox";
export const TEXT_STYLE_CLASS = (index: number): string =>
  `remark-pdf-text-style-${index}`;

// The roles of elements, of ARIA, and of this package where it has none
export const MATH_ROLE = "math";
export const FOOTNOTES_ROLE = "pdf-footnotes";
export const FOOTNOTE_ROLE = "pdf-footnote";
export const FOOTNOTE_REFERENCE_ROLE = "pdf-noteref";
