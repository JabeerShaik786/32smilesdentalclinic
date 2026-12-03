"use client";

import React from "react";
import { getCleanMedicalAlert } from "@/lib/medicalAlertUtils";
import { getFormulationForMedicine } from "@/lib/medicineCatalogue";

export interface PrescriptionPrintData {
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
 * 32 Smiles Dental Clinic Prescription Print Fallback Layout
 * Preserves the exact Sri Sai 32 Smiles Dental Clinic header, contact info,
 * unified continuous medicine table with composition underneath medicine name,
 * and A4 multi-page table header repetition for browser printing.
 */
export const PrescriptionPrintTemplate: React.FC<PrescriptionPrintData> = ({
  patient,
  doctorName = "",
  date,
  nextAppointment = "",
  diagnosis = "",
  medicines = [],
  advice = "",
  parseDosageFn,
}) => {
  const displayDate = date || new Date().toISOString().split("T")[0];
  const ageGender = `${patient.age ? `${patient.age} Y` : ""} ${patient.gender ? `/ ${patient.gender}` : ""}`.trim();
  const medicalAlert = getCleanMedicalAlert(patient);

  return (
    <div className="a4-print-page bg-white text-slate-900 p-6 sm:p-8 max-w-[210mm] mx-auto text-xs space-y-5 font-sans select-text shadow-sm border border-slate-300 print:border-none print:shadow-none print:p-0">
      {/* Authentic 32 Smiles Clinic Header */}
      <div className="border-b-2 border-[#1e3a8a] pb-3 mb-3 space-y-2">
        <div className="flex justify-between items-start gap-4">
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-[#1e3a8a]">
              Dr. N. Shravan Krishna, <span className="text-xs font-semibold">B.D.S.</span>
            </p>
            <p className="text-[11px] font-semibold text-[#1e3a8a]">
              Consultant Dental Surgeon / Implantologist
            </p>
          </div>
          <div className="text-right text-[11px] text-[#1e3a8a] font-semibold">
            <p>Consulting Hours: Morning 9 A.M. to 1 P.M.</p>
            <p>Evening 4 P.M. to 9 P.M.</p>
          </div>
        </div>
        <div className="bg-[#1e3a8a] text-white px-3 py-1.5 rounded flex items-center justify-between">
          <span className="text-sm font-black tracking-wide uppercase">
            SRI SAI 32 SMILES DENTAL CLINIC
          </span>
          <span className="text-[11px] font-semibold">
            Pillaraya Street, Yanam - 533 464 | Mobile: 81431 48485, Ph: 2321553
          </span>
        </div>
      </div>

      {/* Patient & Appointment Details */}
      <div className="border-b border-slate-300 pb-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
        <div>
          <span className="font-bold text-[#1e3a8a]">Name : </span>
          <span className="font-semibold text-slate-900">{patient.name}</span>
        </div>
        <div className="text-right">
          <span className="font-bold text-[#1e3a8a]">Date : </span>
          <span className="font-semibold text-slate-900">{displayDate}</span>
        </div>
        <div>
          <span className="font-bold text-[#1e3a8a]">Age / Sex : </span>
          <span className="font-semibold text-slate-900">{ageGender || "-"}</span>
        </div>
        <div className="text-right">
          <span className="font-bold text-[#1e3a8a]">Next Appointment : </span>
          <span className="font-semibold text-slate-900">{nextAppointment || "-"}</span>
        </div>
        {medicalAlert ? (
          <div className="col-span-2 pt-1 text-[11px]">
            <span className="font-bold text-rose-700">Medical Alert: </span>
            <span className="font-semibold text-slate-900">{medicalAlert}</span>
          </div>
        ) : null}
      </div>

      {/* Diagnosis Notes */}
      {diagnosis.trim() ? (
        <div className="space-y-1">
          <h3 className="font-bold text-xs text-[#1e3a8a] uppercase tracking-wide">
            Diagnosis
          </h3>
          <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
            {diagnosis.trim()}
          </p>
        </div>
      ) : null}

      {/* Unified Continuous Medicines Table */}
      {medicines.length > 0 ? (
        <div className="space-y-2">
          <div className="text-lg font-serif font-bold text-[#1e3a8a]">Rx</div>
          <table className="w-full border-collapse border border-slate-300 text-xs">
            <thead className="[display:table-header-group]">
              <tr className="bg-[#eef4fb] text-[#0f295c]">
                <th className="border border-slate-300 px-3 py-2 text-left font-bold">
                  Medicine Details
                </th>
                <th className="border border-slate-300 px-3 py-2 text-left font-bold">
                  Dosage / Frequency
                </th>
                <th className="border border-slate-300 px-3 py-2 text-left font-bold">
                  Meal Timing
                </th>
                <th className="border border-slate-300 px-3 py-2 text-left font-bold">
                  Duration
                </th>
                <th className="border border-slate-300 px-3 py-2 text-left font-bold">
                  Instructions
                </th>
              </tr>
            </thead>
            <tbody>
              {medicines.map((med, idx) => {
                const parsed = parseDosageFn
                  ? parseDosageFn(med.dosage)
                  : {
                      morning: med.dosage.toLowerCase().includes("morning") || med.dosage.includes("1-"),
                      afternoon: med.dosage.toLowerCase().includes("afternoon") || med.dosage.includes("-1-"),
                      night: med.dosage.toLowerCase().includes("night") || med.dosage.endsWith("-1"),
                      beforeMeals: med.dosage.toLowerCase().includes("before"),
                      afterMeals: med.dosage.toLowerCase().includes("after"),
                    };

                const times: string[] = [];
                if (parsed.morning) times.push("Morning");
                if (parsed.afternoon) times.push("Afternoon");
                if (parsed.night) times.push("Night");

                const timeStr = times.join(", ") || med.dosage || "-";
                let mealStr = "-";
                if (parsed.beforeMeals) mealStr = "Before Meals";
                else if (parsed.afterMeals) mealStr = "After Meals";

                const fullMedName = [med.name?.trim(), med.strength?.trim()].filter(Boolean).join(" ");
                const composition = (med.composition || getFormulationForMedicine(med.name || "") || "").trim();

                return (
                  <tr
                    key={idx}
                    className={`${idx % 2 === 0 ? "bg-white" : "bg-slate-50/70"} [break-inside:avoid]`}
                  >
                    <td className="border border-slate-300 px-3 py-2 align-top">
                      <div className="font-bold text-slate-900">{fullMedName || "-"}</div>
                      {composition ? (
                        <div className="text-[11px] text-slate-600 font-normal mt-0.5 leading-snug">
                          {composition}
                        </div>
                      ) : null}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-slate-800 align-top">
                      {timeStr}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-slate-800 align-top">
                      {mealStr}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-slate-800 align-top">
                      {med.duration?.trim() || "-"}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-slate-800 align-top">
                      {med.instructions?.trim() || "-"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {/* Doctor Advice / Instructions */}
      {advice.trim() ? (
        <div className="space-y-1">
          <h3 className="font-bold text-xs text-[#1e3a8a] uppercase tracking-wide">
            Advice & Notes
          </h3>
          <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
            {advice.trim()}
          </p>
        </div>
      ) : null}

      {/* Doctor Signature Block */}
      <div className="pt-8 flex justify-end">
        <div className="text-right space-y-1">
          {doctorName ? (
            <p className="text-xs font-bold text-slate-900">{doctorName}</p>
          ) : null}
          <p className="text-[11px] text-slate-700">Consultant Dental Surgeon</p>
        </div>
      </div>
    </div>
  );
};
