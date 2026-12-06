export const BLOCK_CLASS = "remark-pdf-block";
export const INLINE_CODE_CLASS = "remark-pdf-inline-code";
export const TASK_CHECKBOX_CLASS = "remark-pdf-task-checkbox";
export const TEXT_STYLE_CLASS = (index: number): string =>
  `remark-pdf-text-style-${index}`;
export const TOC_CAPTION_CLASS = "remark-pdf-toc-caption";
export const TOC_ENTRY_CLASS = "remark-pdf-toc-entry";
export const TOC_NESTED_CLASS = "remark-pdf-toc-nested";
export const TOC_TEXT_CLASS = "remark-pdf-toc-text";
export const TOC_LINK_CLASS = "remark-pdf-toc-link";
export const TOC_PAGE_CLASS = "remark-pdf-toc-page";

// The roles of elements, of ARIA, and of this package where it has none
export const MATH_ROLE = "math";
export const FOOTNOTE_ROLE = "pdf-footnote";
export const FOOTNOTE_REFERENCE_ROLE = "pdf-noteref";
export const TOC_ROLE = "pdf-toc";
export const TOC_CAPTION_ROLE = "pdf-toc-caption";
export const TOC_ENTRY_ROLE = "pdf-toc-entry";
export const TASK_LIST_ROLE = "pdf-task-list";
