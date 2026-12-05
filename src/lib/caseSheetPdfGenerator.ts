import { PDFDocument, rgb, StandardFonts, PDFFont, RGB } from "pdf-lib";
import { loadTemplateBytes } from "./pdfTemplateLoader";
import { wrapText, downloadPdfBytes, createPdfBlobUrl, printPdfBlob } from "./pdfUtils";

export interface CompletedTreatmentRecord {
  date?: string;
  treatmentDone?: string;
  treatment?: string;
  name?: string;
  remarks?: string;
  notes?: string;
  stage?: string;
}

export interface GenerateCaseSheetPdfOptions {
  patient: {
    id: string;
    name: string;
    age?: number | string;
    gender?: string;
    phone?: string;
    email?: string;
    address?: string;
    occupation?: string;
    refDoctor?: string;
    visit?: string;
    firstVisit?: string;
    allergies?: string;
    medicalNotes?: string;
    surgeries?: string;
    habits?: string;
    bp?: string;
    diabetic?: string;
    pregnancy?: string;
    dentalChart?: Record<number | string, string | string[]>;
  };
  medicalHistoryConditions?: string[];
  medicalHistoryOthers?: string;
  currentMedications?: string;
  chiefComplaint?: string;
  intraOralExam?: string;
  provisionalDiagnosis?: string;
  treatmentAdvised?: string;
  visitDate?: string;
  doctorName?: string;
  costItems?: Array<{ sNo?: string | number; treatment: string; cost: number | string }>;
  totalEstimate?: number | string;
  treatmentRemarks?: Array<{ sNo?: string | number; date?: string; treatmentDone?: string; remarks?: string }>;
  completedTreatments?: CompletedTreatmentRecord[];
}

// Map FDI numbers to column index (0 to 15)
function getToothColIndex(fdi: number): { quadrant: number; colIdx: number } | null {
  if (fdi >= 11 && fdi <= 18) {
    // Upper Right: 18 (col 0) down to 11 (col 7)
    return { quadrant: 1, colIdx: 18 - fdi };
  } else if (fdi >= 21 && fdi <= 28) {
    // Upper Left: 21 (col 8) up to 28 (col 15)
    return { quadrant: 2, colIdx: fdi - 21 + 8 };
  } else if (fdi >= 41 && fdi <= 48) {
    // Lower Right: 48 (col 0) down to 41 (col 7)
    return { quadrant: 4, colIdx: 48 - fdi };
  } else if (fdi >= 31 && fdi <= 38) {
    // Lower Left: 31 (col 8) up to 38 (col 15)
    return { quadrant: 3, colIdx: fdi - 31 + 8 };
  }
  return null;
}

// FDI conversion from 1-32 Odontogram index
const INDEX_TO_FDI: Record<number, number> = {
  1: 18, 2: 17, 3: 16, 4: 15, 5: 14, 6: 13, 7: 12, 8: 11,
  9: 21, 10: 22, 11: 23, 12: 24, 13: 25, 14: 26, 15: 27, 16: 28,
  17: 38, 18: 37, 19: 36, 20: 35, 21: 34, 22: 33, 23: 32, 24: 31,
  25: 41, 26: 42, 27: 43, 28: 44, 29: 45, 30: 46, 31: 47, 32: 48
};

/**
 * Resolves a stored dentalChart key (canonical 1..32 Odontogram index) to its FDI tooth number.
 * Uses INDEX_TO_FDI first so indices 11..32 never collide with FDI numbers 11..32.
 */
function resolveFdiFromChartKey(num: number): number {
  if (!Number.isFinite(num)) return 0;
  if (INDEX_TO_FDI[num]) return INDEX_TO_FDI[num];
  return getToothColIndex(num) ? num : 0;
}

function shortenToothStatus(status: string): string {
  if (!status) return "";
  const s = status.toLowerCase();
  if (s.includes("root canal") || s.includes("rct")) return "RCT";
  if (s.includes("crown") || s.includes("cap")) return "Crown";
  if (s.includes("fill") || s.includes("restoration") || s.includes("composite")) return "Fill";
  if (s.includes("decay") || s.includes("caries") || s.includes("cavity")) return "Decay";
  if (s.includes("miss") || s.includes("absent")) return "Miss";
  if (s.includes("extract")) return "Ext";
  if (s.includes("implant")) return "Imp";
  if (s.includes("bridge")) return "Bridge";
  return status.length > 6 ? status.slice(0, 5) : status;
}

/**
 * Generates the Case Sheet PDF bytes using strict PDF-overlay onto the replacement template (public/caseSheet.pdf).
 */
export async function generateCaseSheetPdfBytes(
  options: GenerateCaseSheetPdfOptions
): Promise<Uint8Array> {
  const {
    patient,
    medicalHistoryConditions = [],
    medicalHistoryOthers = "",
    currentMedications = "",
    chiefComplaint = "",
    intraOralExam = "",
    provisionalDiagnosis = "",
    treatmentAdvised = "",
    visitDate = "",
    doctorName = "",
    costItems = [],
    totalEstimate = "",
    treatmentRemarks = [],
    completedTreatments = [],
  } = options;

  const templateBytes = await loadTemplateBytes("casesheet");
  const doc = await PDFDocument.load(templateBytes);
  const helvetica = await doc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const textColor = rgb(0.08, 0.12, 0.2); // Crisp dark slate

  const pages = doc.getPages();
  const p1 = pages[0];
  const { height: p1H } = p1.getSize();

  // Helper to draw text at upright portrait coordinates (X: left 0..595.32, Y: top 0..841.92)
  const drawP1Text = (
    text: string,
    visX: number,
    visY_top: number,
    opts: { font?: PDFFont; size?: number; color?: RGB } = {}
  ) => {
    if (!text) return;
    const font = opts.font || helvetica;
    const size = opts.size || 9;
    const color = opts.color || textColor;
    p1.drawText(text, {
      x: visX,
      y: p1H - visY_top,
      size,
      font,
      color,
    });
  };

  const displayDate =
    visitDate ||
    patient.visit ||
    patient.firstVisit ||
    new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });

  // ==========================================
  // PAGE 1: PATIENT & CLINICAL RECORD
  // ==========================================

  // 1. Case No & Date (underlines at y=128.6 and y=130.5)
  const caseNo = patient.id ? patient.id.trim() : "";
  if (caseNo) {
    drawP1Text(caseNo, 60, 126, { font: helveticaBold, size: 9 });
  }
  if (displayDate) {
    drawP1Text(displayDate, 493, 128, { font: helveticaBold, size: 9 });
  }

  // 2. Name & Age/Sex (underlines at y=155.1 and y=152.8)
  if (patient.name) {
    drawP1Text(patient.name.trim(), 120, 152, { font: helveticaBold, size: 10 });
  }
  const ageGenderStr = `${patient.age ? `${patient.age} Y` : ""} ${patient.gender ? `/ ${patient.gender}` : ""}`.trim();
  if (ageGenderStr) {
    drawP1Text(ageGenderStr, 515, 150, { font: helveticaBold, size: 9 });
  }

  // 3. Address (line 1 underline at y=178.4, line 2 underline at y=199.0)
  if (patient.address) {
    const addressLines = wrapText(patient.address.trim(), helvetica, 9, 510);
    if (addressLines[0]) {
      drawP1Text(addressLines[0], 60, 175.5, { font: helvetica, size: 9 });
    }
    if (addressLines[1]) {
      drawP1Text(addressLines.slice(1).join(", "), 18, 196, { font: helvetica, size: 9 });
    }
  }

  // 4. Contact: Mobile, Phone (O), Email (underlines at y=225.9 / y=226.3)
  if (patient.phone) {
    drawP1Text(patient.phone.trim(), 60, 223, { font: helvetica, size: 9 });
  }
  const offPhone = (patient as any).officePhone || "";
  if (offPhone) {
    drawP1Text(offPhone.trim(), 310, 223, { font: helvetica, size: 9 });
  }
  if (patient.email) {
    const emailWrapped = wrapText(patient.email.trim(), helvetica, 8, 122)[0] || patient.email.trim();
    drawP1Text(emailWrapped, 455, 223.5, { font: helvetica, size: 8 });
  }

  // 5. Occupation & Referred by (underlines at y=250.5 and y=273.4)
  if (patient.occupation) {
    drawP1Text(patient.occupation.trim(), 150, 247.5, { font: helvetica, size: 9 });
  }
  if (patient.refDoctor) {
    drawP1Text(patient.refDoctor.trim(), 80, 270.5, { font: helvetica, size: 9 });
  }

  // 6. Medical History Indicators: 1. B.P., 2. Diabetic, 3. Pregnancy (y=316.7..328.7)
  const condsLower = medicalHistoryConditions.map(c => c.toLowerCase());
  const medNotesLower = (patient.medicalNotes || "").toLowerCase();

  const isBP = patient.bp || condsLower.some(c => c.includes("b.p") || c.includes("blood pressure") || c.includes("hypertension")) || medNotesLower.includes("hypertension");
  const isDiabetic = patient.diabetic || condsLower.some(c => c.includes("diabet")) || medNotesLower.includes("diabet");
  const isPreg = patient.pregnancy || condsLower.some(c => c.includes("pregnan"));

  const bpVal = patient.bp || (isBP ? "Yes" : "");
  if (bpVal) {
    drawP1Text(bpVal, 68, 326, { font: helveticaBold, size: 9, color: isBP ? rgb(0.8, 0.1, 0.1) : textColor });
  }

  const diabVal = patient.diabetic || (isDiabetic ? "Yes" : "");
  if (diabVal) {
    drawP1Text(diabVal, 335, 326, { font: helveticaBold, size: 9, color: isDiabetic ? rgb(0.8, 0.1, 0.1) : textColor });
  }

  const pregValue = patient.pregnancy || (isPreg ? "Yes" : "");
  if (pregValue) {
    drawP1Text(pregValue, 526, 326, { font: helveticaBold, size: 9, color: textColor });
  }

  // 7. Medical History Table (4 Columns, data boxes y=389.6..445.9)
  // Col 1: Medications (x=25..163)
  if (currentMedications && currentMedications.trim()) {
    const medLines = wrapText(currentMedications.trim(), helvetica, 8, 124);
    medLines.slice(0, 4).forEach((line, i) => {
      drawP1Text(line, 31, 403 + i * 11, { font: helvetica, size: 8 });
    });
  }

  // Col 2: Allergies (x=163..301)
  const allergyList: string[] = [];
  if (patient.allergies) allergyList.push(patient.allergies);
  medicalHistoryConditions.forEach(c => {
    if (c.toLowerCase().includes("allerg") && !allergyList.includes(c)) allergyList.push(c);
  });
  if (allergyList.length > 0) {
    const allergyLines = wrapText(allergyList.join(", "), helvetica, 8, 124);
    allergyLines.slice(0, 4).forEach((line, i) => {
      drawP1Text(line, 169, 403 + i * 11, { font: helvetica, size: 8 });
    });
  }

  // Col 3: Surgeries / Hospitalization (x=301..439)
  const surgText = patient.surgeries || medicalHistoryOthers || "";
  if (surgText && surgText.trim()) {
    const surgLines = wrapText(surgText.trim(), helvetica, 8, 124);
    surgLines.slice(0, 4).forEach((line, i) => {
      drawP1Text(line, 307, 403 + i * 11, { font: helvetica, size: 8 });
    });
  }

  // Col 4: Habits (x=439..577)
  if (patient.habits && patient.habits.trim()) {
    const habitLines = wrapText(patient.habits.trim(), helvetica, 8, 124);
    habitLines.slice(0, 4).forEach((line, i) => {
      drawP1Text(line, 445, 403 + i * 11, { font: helvetica, size: 8 });
    });
  }

  // 8. Chief Complaint (open space y=462..530 above Past Dental History)
  if (chiefComplaint && chiefComplaint.trim()) {
    const chiefLines = wrapText(chiefComplaint.trim(), helvetica, 8.5, 550);
    chiefLines.slice(0, 4).forEach((line, i) => {
      drawP1Text(line, 20, 474 + i * 13, { font: helvetica, size: 8.5 });
    });
  }

  // 9. Tooth Chart Annotations (16 Columns across x=33.4..573.1, width ~33.7pt each)
  const colCenters = [
    50.25, 83.95, 117.65, 151.4, 185.15, 218.8, 252.45, 286.15,
    319.9, 353.7, 387.5, 421.25, 454.95, 488.75, 522.55, 556.25
  ];

  if (patient.dentalChart && typeof patient.dentalChart === "object") {
    Object.entries(patient.dentalChart).forEach(([key, val]) => {
      const num = Number(key);
      const fdi = resolveFdiFromChartKey(num);
      if (!fdi) return;

      const mapping = getToothColIndex(fdi);
      if (!mapping) return;

      const valParts = Array.isArray(val)
        ? val.map(String)
        : String(val || "").split(/\s*\|\s*/).filter(Boolean);
      const shortCodes = Array.from(new Set(valParts.map(shortenToothStatus).filter(Boolean)));
      const shortCode = shortCodes.join("/");
      if (!shortCode) return;

      let fontSize = 7;
      let textToDraw = shortCode;
      while (fontSize > 5.2 && helveticaBold.widthOfTextAtSize(textToDraw, fontSize) > 30) {
        fontSize -= 0.5;
      }
      if (helveticaBold.widthOfTextAtSize(textToDraw, fontSize) > 31) {
        textToDraw = shortCodes[0] || textToDraw.slice(0, 6);
      }

      const cx = colCenters[mapping.colIdx];
      const w = helveticaBold.widthOfTextAtSize(textToDraw, fontSize);

      if (mapping.quadrant === 1 || mapping.quadrant === 2) {
        // Upper annotation row (y=556.6..580.6, above printed FDI 18..28)
        drawP1Text(textToDraw, cx - w / 2, 571, {
          font: helveticaBold,
          size: fontSize,
          color: rgb(0.7, 0.1, 0.1),
        });
      } else {
        // Lower annotation row (y=628.7..651.0, below printed FDI 48..38)
        drawP1Text(textToDraw, cx - w / 2, 642, {
          font: helveticaBold,
          size: fontSize,
          color: rgb(0.7, 0.1, 0.1),
        });
      }
    });
  }

  // 10. Treatment Plan & Clinical Notes (below Treatment Plan: at y=653.9..665.9)
  let planY = 678;
  const fullPlanText = [
    treatmentAdvised ? `Treatment Advised: ${treatmentAdvised}` : "",
    intraOralExam ? `Intra Oral Examination: ${intraOralExam}` : "",
    provisionalDiagnosis ? `Provisional Diagnosis: ${provisionalDiagnosis}` : ""
  ].filter(Boolean).join("\n");

  const planContent = fullPlanText ? fullPlanText.trim() : "";
  if (planContent) {
    for (const rawLine of planContent.split("\n")) {
      const wrapped = wrapText(rawLine, helvetica, 8.5, 550);
      for (const wLine of wrapped) {
        if (planY > 772) break;
        drawP1Text(wLine, 20, planY, { font: helvetica, size: 8.5 });
        planY += 13;
      }
    }
  }

  // 11. Doctor signature (above "Signature of Doctor" at x=415.6..526.7, y=786.9)
  const docSign = doctorName ? doctorName.trim() : "";
  if (docSign) {
    const signWidth = helveticaBold.widthOfTextAtSize(docSign, 8.5);
    const signX = Math.max(360, 471 - signWidth / 2);
    drawP1Text(docSign, signX, 780, { font: helveticaBold, size: 8.5 });
  }

  // ==========================================
  // PAGE 2: COST ESTIMATE, CONSENT & VISITS
  // ==========================================
  if (pages.length > 1) {
    const p2 = pages[1];
    const { height: p2H } = p2.getSize();

    // Helper to draw text on Page 2 matching upright landscape coordinates (841.92 x 595.32)
    const drawP2Text = (
      text: string,
      visX: number,
      visY_top: number,
      opts: { font?: PDFFont; size?: number; color?: RGB } = {}
    ) => {
      if (!text) return;
      const font = opts.font || helvetica;
      const size = opts.size || 8;
      const color = opts.color || textColor;
      p2.drawText(text, {
        x: visX,
        y: p2H - visY_top,
        size,
        font,
        color,
      });
    };

    // 1. Cost Estimate Table (15 data rows y=75.0..302.2)
    const costRowStarts = [
      75.0, 90.1, 105.3, 120.4, 135.6, 150.7, 165.9, 181.0,
      196.2, 211.4, 226.5, 241.6, 256.7, 272.0, 287.1
    ];
    let computedTotal = 0;
    const finalCostItems = costItems || [];

    finalCostItems.slice(0, costRowStarts.length).forEach((item, idx) => {
      const rowBaselineY = costRowStarts[idx] + 11.2;
      const sNoStr = String(item.sNo || idx + 1);
      const costStr = typeof item.cost === "number"
        ? item.cost.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : String(item.cost);

      const numVal = typeof item.cost === "number" ? item.cost : parseFloat(costStr.replace(/[^0-9.]/g, "")) || 0;
      computedTotal += numVal;

      // S.No. (x=36.0..89.7, center 62.8)
      const sNoW = helvetica.widthOfTextAtSize(sNoStr, 7.5);
      drawP2Text(sNoStr, 62.8 - sNoW / 2, rowBaselineY, { font: helvetica, size: 7.5 });

      // Treatment (x=89.7..309.6)
      const trWrapped = wrapText(item.treatment || "", helvetica, 7.5, 206);
      const trStr = trWrapped.length > 1 ? `${trWrapped[0]}…` : (trWrapped[0] || "");
      drawP2Text(trStr, 95, rowBaselineY, { font: helvetica, size: 7.5 });

      // Cost (x=309.6..401.9, right-aligned at 396)
      const costW = helveticaBold.widthOfTextAtSize(costStr, 7.5);
      drawP2Text(costStr, Math.max(314, 396 - costW), rowBaselineY, { font: helveticaBold, size: 7.5 });
    });

    // Total Cost Row (y=302.2..317.5, Cost col x=309.6..401.9)
    if (totalEstimate || computedTotal > 0) {
      const totalCostStr = totalEstimate
        ? (typeof totalEstimate === "number" ? totalEstimate.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(totalEstimate))
        : computedTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

      const totW = helveticaBold.widthOfTextAtSize(totalCostStr, 8);
      drawP2Text(totalCostStr, Math.max(314, 396 - totW), 313, { font: helveticaBold, size: 8 });
    }

    // 2. Consent Date & Time (Date & Time: x=36..94.8, y=548.7..559.8) & Patient Signature
    if (displayDate) {
      drawP2Text(displayDate, 100, 557.5, { font: helveticaBold, size: 8.5 });
    }
    if (patient.name) {
      drawP2Text(patient.name.trim(), 287, 543, { font: helveticaBold, size: 8.5 });
    }

    // 3. Treatment Done / Remarks Table (16 rows on Right Side: x=438.6..820.3)
    const remarkRowStarts = [
      65.2, 94.2, 123.4, 152.4, 181.6, 210.6, 239.8, 268.9,
      298.0, 327.1, 356.2, 385.3, 412.3, 441.3, 470.5, 499.5
    ];
    const treatmentsToUse = completedTreatments || treatmentRemarks || [];
    const validCompleted = treatmentsToUse.filter(t => !t.stage || t.stage.toLowerCase() === "completed");

    validCompleted.slice(0, remarkRowStarts.length).forEach((v, idx) => {
      const rowTop = remarkRowStarts[idx];
      const dateStr = v.date || "";
      const treatStr = v.treatmentDone || v.name || v.treatment || "";
      const remStr = v.remarks || v.notes || "";

      // Col 1: S. No (x=438.6..488.0)
      const rowNumStr = String(idx + 1);
      const rowNumW = helvetica.widthOfTextAtSize(rowNumStr, 7.5);
      drawP2Text(rowNumStr, 463.3 - rowNumW / 2, rowTop + 17, { font: helvetica, size: 7.5 });

      // Col 2: Treatment date (x=488.0..688.9) -> Date + Treatment Name
      if (dateStr) {
        drawP2Text(dateStr, 494, rowTop + 12.5, { font: helveticaBold, size: 7.5 });
      }
      if (treatStr) {
        const treatY = dateStr ? rowTop + 23 : rowTop + 17;
        const treatLine = wrapText(treatStr, helvetica, 7.5, 188)[0] || treatStr;
        drawP2Text(treatLine, 494, treatY, { font: helvetica, size: 7.5 });
      }

      // Col 3: Remarks (x=688.9..820.3)
      if (remStr) {
        const remLines = wrapText(remStr, helvetica, 7.5, 120);
        remLines.slice(0, 2).forEach((rLine, rIdx) => {
          drawP2Text(rLine, 694, rowTop + 12.5 + rIdx * 10.5, { font: helvetica, size: 7.5 });
        });
      }
    });
  }

  return await doc.save();
}

/**
 * Creates a blob URL for previewing or printing the Case Sheet.
 */
export async function generateCaseSheetPdfBlobUrl(
  options: GenerateCaseSheetPdfOptions
): Promise<string> {
  const bytes = await generateCaseSheetPdfBytes(options);
  return createPdfBlobUrl(bytes);
}

/**
 * Generates and downloads the Case Sheet PDF file.
 */
export async function generateAndDownloadCaseSheetPdf(
  options: GenerateCaseSheetPdfOptions
): Promise<void> {
  const bytes = await generateCaseSheetPdfBytes(options);
  const patientName = (options.patient.name || "Patient").replace(/[^a-zA-Z0-9]/g, "_");
  const filename = `32Smiles_CaseSheet_${patientName}_${options.patient.id || "rec"}.pdf`;
  downloadPdfBytes(bytes, filename);
}

/**
 * Prints the Case Sheet PDF directly.
 */
export async function printCaseSheetPdf(
  options: GenerateCaseSheetPdfOptions
): Promise<void> {
  const blobUrl = await generateCaseSheetPdfBlobUrl(options);
  printPdfBlob(blobUrl, `Case Sheet - ${options.patient.name || "Patient"}`);
}
