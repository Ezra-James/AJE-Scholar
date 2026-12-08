import { jsPDF } from 'jspdf';
import type { StudyDocument } from '../types/study';

export function exportStudyNotesToTwoColumnPdf(doc: StudyDocument): void {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = pdf.internal.pageSize.getWidth(); // 595.28pt
  const pageHeight = pdf.internal.pageSize.getHeight(); // 841.89pt
  const marginX = 36;
  const marginTop = 42;
  const marginBottom = 38;
  const colGap = 20;
  const contentWidth = pageWidth - marginX * 2;
  const colWidth = (contentWidth - colGap) / 2;
  const maxY = pageHeight - marginBottom;

  // Draw full-width header on Page 1
  let headerY = marginTop;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(197, 25, 45); // #C5192D
  pdf.text('AJE SCHOLAR · SDG 4 · STUDY NOTES', marginX, headerY);
  headerY += 16;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.setTextColor(15, 23, 42); // #0F172A
  const titleLines = pdf.splitTextToSize(doc.title, contentWidth) as string[];
  pdf.text(titleLines, marginX, headerY);
  headerY += titleLines.length * 19 + 2;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(100, 116, 139); // #64748B
  const metaLine = `${doc.fileName}  ·  ${doc.subjectArea}  ·  ${doc.estimatedReadMinutes} min study`;
  const metaLines = pdf.splitTextToSize(metaLine, contentWidth) as string[];
  pdf.text(metaLines, marginX, headerY);
  headerY += metaLines.length * 11 + 8;

  // Horizontal rule under Page 1 header
  pdf.setDrawColor(203, 213, 225); // #CBD5E1
  pdf.setLineWidth(0.75);
  pdf.line(marginX, headerY, pageWidth - marginX, headerY);

  const firstPageColTopY = headerY + 18;
  const subsequentPageColTopY = marginTop + 18;

  const drawColumnDivider = (topY: number) => {
    const dividerX = marginX + colWidth + colGap / 2;
    pdf.setDrawColor(226, 232, 240); // #E2E8F0
    pdf.setLineWidth(0.5);
    pdf.line(dividerX, topY - 4, dividerX, maxY);
  };

  drawColumnDivider(firstPageColTopY);

  let colIndex: 0 | 1 = 0;
  let currentColTopY = firstPageColTopY;
  let y = firstPageColTopY;

  const getColX = () => (colIndex === 0 ? marginX : marginX + colWidth + colGap);

  const advanceColumnOrPage = () => {
    if (colIndex === 0) {
      colIndex = 1;
      y = currentColTopY;
    } else {
      pdf.addPage();
      colIndex = 0;
      currentColTopY = subsequentPageColTopY;
      y = currentColTopY;

      // Subtle running header on pages 2+
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(100, 116, 139);
      const shortTitle =
        doc.title.length > 72 ? `${doc.title.slice(0, 69)}...` : doc.title;
      pdf.text(`AJE Scholar · ${shortTitle}`, marginX, marginTop - 4);
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.5);
      pdf.line(marginX, marginTop + 4, pageWidth - marginX, marginTop + 4);

      drawColumnDivider(currentColTopY);
    }
  };

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > maxY) {
      advanceColumnOrPage();
    }
  };

  const writeLines = (
    text: string,
    options: {
      fontSize?: number;
      lineHeight?: number;
      style?: 'normal' | 'bold' | 'italic';
      color?: [number, number, number];
      indent?: number;
      prefix?: string;
      spaceAfter?: number;
    } = {}
  ) => {
    const {
      fontSize = 9,
      lineHeight = 12.5,
      style = 'normal',
      color = [51, 65, 85],
      indent = 0,
      prefix = '',
      spaceAfter = 4,
    } = options;

    pdf.setFont('helvetica', style);
    pdf.setFontSize(fontSize);
    pdf.setTextColor(color[0], color[1], color[2]);

    const availableWidth = colWidth - indent;
    const wrapped = pdf.splitTextToSize(text, availableWidth) as string[];

    for (let i = 0; i < wrapped.length; i++) {
      ensureSpace(lineHeight);
      const x = getColX();
      if (i === 0 && prefix) {
        pdf.text(prefix, x, y);
      }
      pdf.text(wrapped[i], x + indent, y);
      y += lineHeight;
    }
    y += spaceAfter;
  };

  const writeSectionHeading = (kicker: string | null, heading: string) => {
    ensureSpace(34);
    if (kicker) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.setTextColor(197, 25, 45);
      pdf.text(kicker, getColX(), y);
      y += 10;
    }
    writeLines(heading, {
      fontSize: 11,
      lineHeight: 14,
      style: 'bold',
      color: [15, 23, 42],
      spaceAfter: 4,
    });
  };

  // 1. Executive Summary & Core Thesis
  writeSectionHeading('OVERVIEW', 'Executive Summary');
  if (doc.executiveSummary.trim()) {
    writeLines(doc.executiveSummary, { fontSize: 9, lineHeight: 12.5, spaceAfter: 6 });
  }

  if (doc.coreThesis.trim()) {
    ensureSpace(26);
    writeLines(`Core Thesis: ${doc.coreThesis}`, {
      fontSize: 8.8,
      lineHeight: 12,
      style: 'bold',
      color: [15, 76, 129],
      spaceAfter: 10,
    });
  }

  // 2. Topic Sections
  doc.sections.forEach((sec, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    writeSectionHeading(`TOPIC ${num}`, sec.title || `Topic ${num}`);
    if (sec.summary.trim()) {
      writeLines(sec.summary, { fontSize: 8.8, lineHeight: 12, spaceAfter: 5 });
    }

    if (sec.keyPoints.length > 0) {
      ensureSpace(14);
      writeLines('Key Ideas', {
        fontSize: 8,
        lineHeight: 10,
        style: 'bold',
        color: [100, 116, 139],
        spaceAfter: 2,
      });
      sec.keyPoints.forEach((pt) => {
        writeLines(pt, {
          fontSize: 8.6,
          lineHeight: 11.8,
          indent: 9,
          prefix: '•',
          spaceAfter: 2.5,
        });
      });
      y += 2;
    }

    if (sec.abstractPrinciple) {
      writeLines(`Abstract Principle: ${sec.abstractPrinciple}`, {
        fontSize: 8.5,
        lineHeight: 11.8,
        style: 'italic',
        color: [15, 76, 129],
        spaceAfter: 4,
      });
    }

    if (sec.examplesOrContext.length > 0) {
      sec.examplesOrContext.forEach((ex) => {
        writeLines(ex, {
          fontSize: 8.3,
          lineHeight: 11.3,
          color: [71, 85, 105],
          indent: 9,
          prefix: '–',
          spaceAfter: 2,
        });
      });
    }

    y += 7;
  });

  // 3. Frameworks & Models
  if (doc.frameworks.length > 0) {
    writeSectionHeading('SYNTHESIS', 'Core Frameworks & Models');
    doc.frameworks.forEach((fw) => {
      ensureSpace(28);
      writeLines(`${fw.name} (${fw.expression})`, {
        fontSize: 8.8,
        lineHeight: 11.8,
        style: 'bold',
        color: [15, 23, 42],
        spaceAfter: 1.5,
      });
      writeLines(fw.explanation, {
        fontSize: 8.4,
        lineHeight: 11.4,
        color: [71, 85, 105],
        spaceAfter: 5,
      });
    });
    y += 4;
  }

  // 4. Essential Terminology
  if (doc.glossary.length > 0) {
    writeSectionHeading('TERMINOLOGY', 'Key Terms');
    doc.glossary.forEach((term) => {
      ensureSpace(22);
      writeLines(`${term.term}: ${term.definition}`, {
        fontSize: 8.4,
        lineHeight: 11.4,
        color: [51, 65, 85],
        spaceAfter: 3.5,
      });
    });
  }

  // Page numbers across all pages
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(148, 163, 184);
    pdf.text(
      `Page ${p} of ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 18,
      { align: 'right' }
    );
  }

  const safeSlug = doc.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'study-notes';
  pdf.save(`${safeSlug}-2col-notes.pdf`);
}
