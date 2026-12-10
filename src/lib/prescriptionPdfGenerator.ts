import { PDFDocument, PDFPage, rgb, StandardFonts, PDFFont, RGB } from "pdf-lib";
import { loadTemplateBytes } from "./pdfTemplateLoader";
import { wrapText, downloadPdfBytes, createPdfBlobUrl, printPdfBlob } from "./pdfUtils";
import { getCleanMedicalAlert } from "./medicalAlertUtils";
import { getFormulationForMedicine } from "./medicineCatalogue";

export interface GeneratePrescriptionPdfOptions {
  patient: {
    id: string;
    name: string;
    age?: number | string;
    gender?: string;
    phone?: string;
    medicalNotes?: string;
    allergies?: string;
    medicalConditions?: string;
    medicalHistory?: string[];
    medicalHistoryOthers?: string;
  };
  doctorName?: string;
  date?: string;
  nextAppointment?: string;
  diagnosis?: string;
  medicines: Array<{
    name: string;
    composition?: string;
    dosage: string;
    duration: string;
    instructions: string;
    strength?: string;
    quantity?: string;
  }>;
  advice?: string;
  parseDosageFn?: (dosageStr: string) => {
    morning: boolean;
    afternoon: boolean;
    night: boolean;
    beforeMeals: boolean;
    afterMeals: boolean;
  };
}

/**
 * Wraps text strictly within maxWidth, breaking overly long tokens safely so
 * cell text never spills across column borders.
 */
function wrapCellText(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  if (!text || !text.trim()) return [];
  const rawLines = wrapText(text.trim(), font, fontSize, maxWidth);
  const safeLines: string[] = [];

  for (const line of rawLines) {
    if (font.widthOfTextAtSize(line, fontSize) <= maxWidth) {
      safeLines.push(line);
      continue;
    }
    let chunk = "";
    for (const ch of line) {
      const test = chunk + ch;
      if (chunk && font.widthOfTextAtSize(test, fontSize) > maxWidth) {
        safeLines.push(chunk);
        chunk = ch;
      } else {
        chunk = test;
      }
    }
    if (chunk) safeLines.push(chunk);
  }
  return safeLines;
}

/**
 * Resolves display frequency ("Morning, Night") and meal timing ("After Meals")
 * consistently with the clinical Prescription Builder checkboxes.
 */
function resolveDosageAndMealTiming(
  dosageStr: string,
  parseDosageFn?: GeneratePrescriptionPdfOptions["parseDosageFn"]
): { frequency: string; mealTiming: string } {
  const raw = (dosageStr || "").trim();
  if (!raw) return { frequency: "-", mealTiming: "-" };

  const parsed = parseDosageFn
    ? parseDosageFn(raw)
    : {
        morning: raw.toLowerCase().includes("morning") || raw.includes("1-"),
        afternoon: raw.toLowerCase().includes("afternoon") || raw.includes("-1-"),
        night: raw.toLowerCase().includes("night") || raw.endsWith("-1"),
        beforeMeals: raw.toLowerCase().includes("before"),
        afterMeals: raw.toLowerCase().includes("after"),
      };

  const times: string[] = [];
  if (parsed.morning) times.push("Morning");
  if (parsed.afternoon) times.push("Afternoon");
  if (parsed.night) times.push("Night");

  const frequency = times.length > 0 ? times.join(", ") : raw;
  let mealTiming = "-";
  if (parsed.beforeMeals) mealTiming = "Before Meals";
  else if (parsed.afterMeals) mealTiming = "After Meals";

  return { frequency, mealTiming };
}

/**
 * Generates the Prescription PDF bytes using strict PDF-overlay onto the original
 * 32 Smiles template (public/prescription.pdf), rendering all medicines inside one
 * unified continuous table with medicine name + composition underneath.
 */
export async function generatePrescriptionPdfBytes(
  options: GeneratePrescriptionPdfOptions
): Promise<Uint8Array> {
  const {
    patient,
    doctorName = "",
    date,
    nextAppointment = "",
    diagnosis = "",
    medicines = [],
    advice = "",
    parseDosageFn,
  } = options;

  const templateBytes = await loadTemplateBytes("prescription");
  const doc = await PDFDocument.load(templateBytes);
  const templateSrcDoc = await PDFDocument.load(templateBytes);

  const helvetica = await doc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const textColor = rgb(0.08, 0.12, 0.2);
  const subTextColor = rgb(0.28, 0.34, 0.42);
  const primaryBlue = rgb(0.05, 0.22, 0.48);
  const headerFill = rgb(0.92, 0.95, 0.99);
  const headerBorder = rgb(0.18, 0.36, 0.62);
  const cellBorder = rgb(0.68, 0.75, 0.85);
  const zebraFill = rgb(0.975, 0.985, 0.996);
  const whiteFill = rgb(1, 1, 1);

  const toPdfPt = (page: PDFPage, visX: number, visY_top: number) => ({
    x: visX,
    y: page.getSize().height - visY_top,
  });

  const drawTextAt = (
    page: PDFPage,
    text: string,
    visX: number,
    visY_top: number,
    opts: { font?: PDFFont; size?: number; color?: RGB } = {}
  ) => {
    if (!text) return;
    const { x, y } = toPdfPt(page, visX, visY_top);
    page.drawText(text, {
      x,
      y,
      size: opts.size || 9,
      font: opts.font || helvetica,
      color: opts.color || textColor,
    });
  };

  const drawRectAt = (
    page: PDFPage,
    visX: number,
    visY_top: number,
    visW: number,
    visH: number,
    opts: { color?: RGB; borderColor?: RGB; borderWidth?: number } = {}
  ) => {
    const pageH = page.getSize().height;
    page.drawRectangle({
      x: visX,
      y: pageH - (visY_top + visH),
      width: visW,
      height: visH,
      color: opts.color,
      borderColor: opts.borderColor,
      borderWidth: opts.borderWidth,
    });
  };

  const drawLineAt = (
    page: PDFPage,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    thickness: number = 0.5,
    color: RGB = cellBorder
  ) => {
    page.drawLine({
      start: toPdfPt(page, x1, y1),
      end: toPdfPt(page, x2, y2),
      thickness,
      color,
    });
  };

  const displayDate =
    date ||
    new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });

  const ageGenderStr = `${patient.age ? `${patient.age} Y` : ""} ${patient.gender ? `/ ${patient.gender}` : ""}`.trim();
  const medicalAlert = getCleanMedicalAlert(patient);
  const nextApptStr = nextAppointment ? nextAppointment.trim() : "";
  const docToPrint = doctorName ? doctorName.trim() : "";

  const stampHeaderAndDoctor = (page: PDFPage, includeSidebarDetails: boolean) => {
    // Left patient info: Name: (y=157.7..171.8), Age / Sex : (y=174.8..188.8)
    if (patient.name) {
      drawTextAt(page, patient.name.trim(), 55, 169, { font: helveticaBold, size: 10 });
    }
    if (ageGenderStr) {
      drawTextAt(page, ageGenderStr, 77, 186, { font: helveticaBold, size: 9.5 });
    }

    // Right sidebar: Date : (cover printed dots cleanly), Next Appointmnet : (under label)
    if (displayDate) {
      drawRectAt(page, 496, 154, 86, 15, { color: whiteFill });
      drawTextAt(page, displayDate, 500, 165, { font: helveticaBold, size: 9.5 });
    }
    if (nextApptStr) {
      drawTextAt(page, nextApptStr, 461, 199, { font: helveticaBold, size: 8.5 });
    }

    if (includeSidebarDetails) {
      let rightColY = 222;

      if (diagnosis && diagnosis.trim()) {
        drawTextAt(page, "DIAGNOSIS:", 461, rightColY, { font: helveticaBold, size: 8, color: rgb(0.01, 0.32, 0.68) });
        rightColY += 12;
        const diagLines = wrapCellText(diagnosis.trim(), helvetica, 7.8, 122);
        diagLines.slice(0, 6).forEach((line) => {
          drawTextAt(page, line, 461, rightColY, { font: helvetica, size: 7.8 });
          rightColY += 11;
        });
        rightColY += 6;
      }

      if (medicalAlert && medicalAlert.trim()) {
        drawTextAt(page, "MEDICAL ALERT:", 461, rightColY, { font: helveticaBold, size: 8, color: rgb(0.8, 0.1, 0.1) });
        rightColY += 12;
        const alertLines = wrapCellText(medicalAlert.trim(), helvetica, 7.8, 122);
        alertLines.slice(0, 5).forEach((line) => {
          drawTextAt(page, line, 461, rightColY, { font: helvetica, size: 7.8 });
          rightColY += 11;
        });
        rightColY += 6;
      }

      const adviceText = advice ? advice.trim() : "";
      if (adviceText) {
        drawTextAt(page, "ADVICE & NOTES:", 461, rightColY, { font: helveticaBold, size: 8, color: rgb(0.01, 0.32, 0.68) });
        rightColY += 12;
        const adviceLines = wrapCellText(adviceText, helvetica, 7.5, 122);
        adviceLines.slice(0, 14).forEach((line) => {
          if (rightColY < 695) {
            drawTextAt(page, line, 461, rightColY, { font: helvetica, size: 7.5 });
            rightColY += 10.5;
          }
        });
      }
    }

    if (docToPrint) {
      const docLines = wrapCellText(docToPrint, helveticaBold, 8, 124);
      let docY = 716;
      docLines.slice(0, 2).forEach((line) => {
        drawTextAt(page, line, 461, docY, { font: helveticaBold, size: 8 });
        docY += 10;
      });
      drawTextAt(page, "Consultant Dental Surgeon", 461, docY + 1, { font: helvetica, size: 7.5 });
    }
  };

  // ==========================================
  // UNIFIED CONTINUOUS MEDICINES TABLE (Under Rx)
  // Visual Bounds: X = 14..446 (width = 432 pt), Y_top = 232..752
  // Vertical divider in template is at X = 454.4; bottom line at Y = 765.1
  // ==========================================
  const TABLE_LEFT = 14;
  const TABLE_WIDTH = 432;
  const TABLE_TOP_Y = 232;
  const TABLE_BOTTOM_LIMIT = 752;
  const HEADER_HEIGHT = 24;
  const PAD_X = 4;
  const PAD_TOP = 6;
  const PAD_BOTTOM = 5;

  const COLUMNS = [
    { x: 14, w: 148, headerLines: ["Medicine Details"] },
    { x: 162, w: 74, headerLines: ["Dosage /", "Frequency"] },
    { x: 236, w: 58, headerLines: ["Meal", "Timing"] },
    { x: 294, w: 52, headerLines: ["Duration"] },
    { x: 346, w: 100, headerLines: ["Instructions"] },
  ] as const;

  const drawTableHeader = (page: PDFPage, startY: number): number => {
    drawRectAt(page, TABLE_LEFT, startY, TABLE_WIDTH, HEADER_HEIGHT, {
      color: headerFill,
      borderColor: headerBorder,
      borderWidth: 0.75,
    });

    for (let i = 1; i < COLUMNS.length; i++) {
      drawLineAt(page, COLUMNS[i].x, startY, COLUMNS[i].x, startY + HEADER_HEIGHT, 0.5, headerBorder);
    }

    COLUMNS.forEach((col) => {
      if (col.headerLines.length === 1) {
        drawTextAt(page, col.headerLines[0], col.x + PAD_X, startY + 14.5, {
          font: helveticaBold,
          size: 7.5,
          color: primaryBlue,
        });
      } else {
        drawTextAt(page, col.headerLines[0], col.x + PAD_X, startY + 10.0, {
          font: helveticaBold,
          size: 7.2,
          color: primaryBlue,
        });
        drawTextAt(page, col.headerLines[1], col.x + PAD_X, startY + 19.0, {
          font: helveticaBold,
          size: 7.2,
          color: primaryBlue,
        });
      }
    });

    return startY + HEADER_HEIGHT;
  };

  let currentPage = doc.getPages()[0];
  let nextInsertIndex = 1; // Insert continuation pages before Page 2 (Telugu instructions)
  stampHeaderAndDoctor(currentPage, true);

  const validMedicines = (medicines || []).filter((m) => m.name && m.name.trim());

  if (validMedicines.length > 0) {
    let tableY = drawTableHeader(currentPage, TABLE_TOP_Y);

    for (let idx = 0; idx < validMedicines.length; idx++) {
      const med = validMedicines[idx];
      const fullMedName = [med.name.trim(), med.strength?.trim()].filter(Boolean).join(" ");
      const composition = (med.composition !== undefined ? med.composition : (getFormulationForMedicine(med.name) || "")).trim();
      const { frequency, mealTiming } = resolveDosageAndMealTiming(med.dosage, parseDosageFn);
      const durationStr = med.duration?.trim() || "-";
      const instructionsStr = med.instructions?.trim() || "-";

      const nameLines = wrapCellText(fullMedName, helveticaBold, 8, COLUMNS[0].w - PAD_X * 2);
      const compLines = composition
        ? wrapCellText(composition, helvetica, 7, COLUMNS[0].w - PAD_X * 2)
        : [];
      const freqLines = wrapCellText(frequency, helvetica, 7.5, COLUMNS[1].w - PAD_X * 2);
      const mealLines = wrapCellText(mealTiming, helvetica, 7.5, COLUMNS[2].w - PAD_X * 2);
      const durLines = wrapCellText(durationStr, helvetica, 7.5, COLUMNS[3].w - PAD_X * 2);
      const instrLines = wrapCellText(instructionsStr, helvetica, 7.5, COLUMNS[4].w - PAD_X * 2);

      const col0Height =
        nameLines.length * 9.5 + (compLines.length > 0 ? 2 + compLines.length * 8.5 : 0);
      const col1Height = Math.max(1, freqLines.length) * 9.5;
      const col2Height = Math.max(1, mealLines.length) * 9.5;
      const col3Height = Math.max(1, durLines.length) * 9.5;
      const col4Height = Math.max(1, instrLines.length) * 9.5;

      const maxContentH = Math.max(col0Height, col1Height, col2Height, col3Height, col4Height);
      const rowHeight = Math.max(22, maxContentH + PAD_TOP + PAD_BOTTOM);

      // Continue cleanly onto a cloned template page if row exceeds bottom boundary
      if (tableY + rowHeight > TABLE_BOTTOM_LIMIT) {
        const [contPage] = templateSrcDoc ? await doc.copyPages(templateSrcDoc, [0]) : [currentPage];
        if (contPage !== currentPage) {
          doc.insertPage(nextInsertIndex, contPage);
          nextInsertIndex++;
          currentPage = contPage;
          stampHeaderAndDoctor(currentPage, false);
          tableY = drawTableHeader(currentPage, TABLE_TOP_Y);
        }
      }

      // Draw row background and unified table cell borders
      drawRectAt(currentPage, TABLE_LEFT, tableY, TABLE_WIDTH, rowHeight, {
        color: idx % 2 === 1 ? zebraFill : whiteFill,
        borderColor: cellBorder,
        borderWidth: 0.5,
      });

      for (let c = 1; c < COLUMNS.length; c++) {
        drawLineAt(currentPage, COLUMNS[c].x, tableY, COLUMNS[c].x, tableY + rowHeight, 0.5, cellBorder);
      }

      // Col 1: Medicine Name (bold) + Composition underneath (untruncated)
      let cellY = tableY + PAD_TOP + 6;
      nameLines.forEach((line) => {
        drawTextAt(currentPage, line, COLUMNS[0].x + PAD_X, cellY, {
          font: helveticaBold,
          size: 8,
          color: textColor,
        });
        cellY += 9.5;
      });
      if (compLines.length > 0) {
        cellY += 2;
        compLines.forEach((line) => {
          drawTextAt(currentPage, line, COLUMNS[0].x + PAD_X, cellY, {
            font: helvetica,
            size: 7,
            color: subTextColor,
          });
          cellY += 8.5;
        });
      }

      // Col 2: Dosage / Frequency
      let fY = tableY + PAD_TOP + 6;
      (freqLines.length > 0 ? freqLines : ["-"]).forEach((line) => {
        drawTextAt(currentPage, line, COLUMNS[1].x + PAD_X, fY, { font: helvetica, size: 7.5 });
        fY += 9.5;
      });

      // Col 3: Meal Timing
      let mY = tableY + PAD_TOP + 6;
      (mealLines.length > 0 ? mealLines : ["-"]).forEach((line) => {
        drawTextAt(currentPage, line, COLUMNS[2].x + PAD_X, mY, { font: helvetica, size: 7.5 });
        mY += 9.5;
      });

      // Col 4: Duration
      let dY = tableY + PAD_TOP + 6;
      (durLines.length > 0 ? durLines : ["-"]).forEach((line) => {
        drawTextAt(currentPage, line, COLUMNS[3].x + PAD_X, dY, { font: helvetica, size: 7.5 });
        dY += 9.5;
      });

      // Col 5: Instructions
      let iY = tableY + PAD_TOP + 6;
      (instrLines.length > 0 ? instrLines : ["-"]).forEach((line) => {
        drawTextAt(currentPage, line, COLUMNS[4].x + PAD_X, iY, { font: helvetica, size: 7.5 });
        iY += 9.5;
      });

      tableY += rowHeight;
    }
  }

  return await doc.save();
}

/**
 * Creates a blob URL for previewing or printing the Prescription.
 */
export async function generatePrescriptionPdfBlobUrl(
  options: GeneratePrescriptionPdfOptions
): Promise<string> {
  const bytes = await generatePrescriptionPdfBytes(options);
  return createPdfBlobUrl(bytes);
}

/**
 * Generates and downloads the Prescription PDF file.
 */
export async function generateAndDownloadPrescriptionPdf(
  options: GeneratePrescriptionPdfOptions
): Promise<void> {
  const bytes = await generatePrescriptionPdfBytes(options);
  const patientName = (options.patient.name || "Patient").replace(/[^a-zA-Z0-9]/g, "_");
  const filename = `32Smiles_Prescription_${patientName}_${options.patient.id || "rec"}.pdf`;
  downloadPdfBytes(bytes, filename);
}

/**
 * Prints the Prescription PDF directly.
 */
export async function printPrescriptionPdf(
  options: GeneratePrescriptionPdfOptions
): Promise<void> {
  const blobUrl = await generatePrescriptionPdfBlobUrl(options);
  printPdfBlob(blobUrl, `Prescription - ${options.patient.name || "Patient"}`);
}
