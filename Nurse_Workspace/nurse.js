
"use strict";

/* =========================================
   CARETRACK NURSE WORKSPACE
========================================= */

const KEY = {
    user: "caretrackUser",
    patients: "caretrackDoctorPatients_v1",
    icu: "caretrackICUPatients_v1",
    alerts: "caretrackEmergencyAlerts_v1",
    observations: "caretrackICUObservations_v1",
    vitals: "caretrackNurseVitals_v1",
    medications: "caretrackNurseMedications_v1",
    notes: "caretrackNurseNotes_v1",
    handovers: "caretrackNurseHandovers_v1"
};

const $ = id => document.getElementById(id);

function read(key) {
    try {
        const value = JSON.parse(localStorage.getItem(key) || "[]");
        return Array.isArray(value) ? value : [];
    } catch {
        return [];
    }
}

function save(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch (error) {
        console.error(error);
        toast("Could not save data.", "error");
        return false;
    }
}

function makeId() {
    return "CT-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
}

function timeNow() {
    const date = new Date();
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
}

function dateFormat(value) {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function toast(message, type = "success") {
    const container = $("toastContainer");
    if (!container) return;

    const item = document.createElement("div");
    item.className = "toast " + type;
    item.textContent = message;
    container.appendChild(item);

    setTimeout(() => item.remove(), 3500);
}

function message(id, text, success = true) {
    const element = $(id);
    if (!element) return;

    element.textContent = text;
    element.classList.toggle("error", !success);
}

function addRecord(key, record) {
    const records = read(key);
    records.push(record);
    return save(key, records);
}

function getUser() {
    try {
        return JSON.parse(
            sessionStorage.getItem(KEY.user) ||
            localStorage.getItem(KEY.user) ||
            "null"
        ) || {};
    } catch {
        return {};
    }
}

const nurse = getUser();
const nurseName = nurse.name || "Nurse Ayesha";
const nurseId = nurse.id || nurse.staffId || "NUR001";

function patients() {
    return read(KEY.patients);
}

function patientById(id) {
    return patients().find(patient => patient.patientId === id);
}

function patientName(id) {
    return patientById(id)?.name || id || "Unknown";
}

function icuPatients() {
    return read(KEY.icu);
}


/* =========================================
   NAVIGATION
========================================= */

const pages = [
    "dashboard",
    "patients",
    "vitals",
    "medications",
    "icu",
    "emergency",
    "notes",
    "handover"
];

const titles = {
    dashboard: "Nurse Dashboard",
    patients: "My Patients",
    vitals: "Vital Signs",
    medications: "Medication Administration",
    icu: "ICU Nursing Station",
    emergency: "Emergency Alerts",
    notes: "Nursing Notes",
    handover: "Shift Handover"
};

function navigate(page) {
    if (!pages.includes(page)) page = "dashboard";

    pages.forEach(name => {
        const section = $(name);
        if (!section) return;

        section.classList.toggle("active", name === page);
        section.hidden = name !== page;
    });

    document.querySelectorAll("[data-go]").forEach(link => {
        link.classList.toggle("active", link.dataset.go === page);
    });

    if ($("pageTitle")) $("pageTitle").textContent = titles[page];

    $("sidebar")?.classList.remove("open");

    if (location.hash !== "#" + page) {
        history.replaceState(null, "", "#" + page);
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
}

function setupNavigation() {
    document.querySelectorAll("[data-go]").forEach(link => {
        link.addEventListener("click", event => {
            event.preventDefault();
            navigate(link.dataset.go);
        });
    });

    $("mobileMenu")?.addEventListener("click", () => {
        $("sidebar")?.classList.toggle("open");
    });

    const requested = location.hash.replace("#", "");
    navigate(pages.includes(requested) ? requested : "dashboard");
}


/* =========================================
   PROFILE
========================================= */

function setupProfile() {
    if ($("nurseName")) $("nurseName").textContent = nurseName;
    if ($("nurseId")) $("nurseId").textContent = nurseId;
    if ($("welcomeName")) {
        $("welcomeName").textContent =
            nurseName.replace(/^Nurse\s*/i, "");
    }

    if ($("currentDate")) {
        $("currentDate").textContent =
            new Date().toLocaleDateString(undefined, {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric"
            });
    }

    if ($("vitalsTime")) $("vitalsTime").value = timeNow();
    if ($("medTime")) $("medTime").value = timeNow();
}


/* =========================================
   DROPDOWNS
========================================= */

function fillPatientSelect(id, icuOnly = false) {
    const select = $(id);
    if (!select) return;

    const previous = select.value;
    select.replaceChildren(new Option("Select patient", ""));

    let list = patients();

    if (icuOnly) {
        const ids = icuPatients().map(item => item.patientId);
        list = list.filter(patient => ids.includes(patient.patientId));
    }

    list.forEach(patient => {
        select.add(new Option(
            `${patient.name} (${patient.patientId})`,
            patient.patientId
        ));
    });

    if ([...select.options].some(option => option.value === previous)) {
        select.value = previous;
    }
}

function refreshDropdowns() {
    [
        "vitalsPatient",
        "medPatient",
        "alertPatient",
        "notePatient",
        "handoverPatient"
    ].forEach(id => fillPatientSelect(id));

    fillPatientSelect("icuPatient", true);
}


/* =========================================
   TABLE AND DISPLAY HELPERS
========================================= */

function emptyRow(tbody, columns, text) {
    if (!tbody) return;

    const tr = document.createElement("tr");
    const td = document.createElement("td");

    td.colSpan = columns;
    td.className = "empty-state";
    td.textContent = text;

    tr.appendChild(td);
    tbody.appendChild(tr);
}

function cell(tr, value) {
    const td = document.createElement("td");
    td.textContent = value ?? "—";
    tr.appendChild(td);
}

function badge(value) {
    const span = document.createElement("span");
    const status = String(value || "Pending").toLowerCase().replace(/\s+/g, "-");

    span.className = "status-badge status-" + status;
    span.textContent = value || "Pending";

    return span;
}

function emptyMessage(container, text) {
    if (!container) return;

    const p = document.createElement("p");
    p.className = "empty-state";
    p.textContent = text;
    container.appendChild(p);
}

function recordItem(title, description, meta) {
    const item = document.createElement("div");
    item.className = "record-item";

    const heading = document.createElement("div");
    heading.className = "record-item-header";

    const strong = document.createElement("strong");
    strong.textContent = title;

    const time = document.createElement("span");
    time.textContent = meta || "";

    heading.append(strong, time);

    const details = document.createElement("p");
    details.textContent = description || "";

    item.append(heading, details);
    return item;
}


/* =========================================
   PATIENTS
========================================= */

function renderPatients() {
    const tbody = $("patientTableBody");
    if (!tbody) return;

    tbody.replaceChildren();

    const search = ($("patientSearch")?.value || "").toLowerCase();
    const filter = $("patientStatusFilter")?.value || "";

    const list = patients().filter(patient => {
        const text = [
            patient.name,
            patient.patientId,
            patient.condition
        ].join(" ").toLowerCase();

        return text.includes(search) &&
            (!filter || patient.status === filter);
    });

    if (!list.length) {
        emptyRow(
            tbody,
            6,
            "No patients found. Register patients in the Doctor Workspace."
        );
    }

    list.forEach(patient => {
        const tr = document.createElement("tr");

        cell(tr, patient.name);
        cell(tr, patient.patientId);
        cell(tr, patient.age);
        cell(tr, patient.gender);
        cell(tr, patient.condition);

        const td = document.createElement("td");
        td.appendChild(badge(patient.status));
        tr.appendChild(td);

        tbody.appendChild(tr);
    });

    refreshDropdowns();
}


/* =========================================
   VITAL SIGNS
========================================= */

function renderVitals() {
    const container = $("recentVitalsList");
    if (!container) return;

    container.replaceChildren();

    const records = read(KEY.vitals).slice().reverse();

    if (!records.length) {
        emptyMessage(container, "No vital signs recorded yet.");
        return;
    }

    records.forEach(record => {
        const details =
            `BP: ${record.bloodPressure} | HR: ${record.heartRate} bpm | ` +
            `Temperature: ${record.temperature} °C | SpO₂: ${record.spo2 || "—"}% | ` +
            `RR: ${record.respiratoryRate || "—"}`;

        const item = recordItem(
            record.patientName,
            details,
            dateFormat(record.createdAt)
        );

        if (record.note) {
            const note = document.createElement("p");
            note.textContent = "Note: " + record.note;
            item.appendChild(note);
        }

        container.appendChild(item);
    });
}

function submitVitals(event) {
    event.preventDefault();

    const patient = patientById($("vitalsPatient").value);

    if (!patient) {
        message("vitalsMessage", "Select a valid patient.", false);
        return;
    }

    const record = {
        id: makeId(),
        patientId: patient.patientId,
        patientName: patient.name,
        bloodPressure: $("bloodPressure").value.trim(),
        heartRate: $("heartRate").value.trim(),
        temperature: $("temperature").value.trim(),
        spo2: $("spo2").value.trim(),
        respiratoryRate: $("respiratoryRate").value.trim(),
        time: $("vitalsTime").value || timeNow(),
        note: $("vitalsNote").value.trim(),
        nurseName,
        nurseId,
        createdAt: new Date().toISOString()
    };

    if (!record.bloodPressure || !record.heartRate || !record.temperature) {
        message("vitalsMessage", "Complete the required fields.", false);
        return;
    }

    if (addRecord(KEY.vitals, record)) {
        $("vitalsForm").reset();
        $("vitalsTime").value = timeNow();

        message("vitalsMessage", "Vital signs saved successfully.");
        renderVitals();
        toast("Vital signs recorded.");
    }
}


/* =========================================
   MEDICATIONS
========================================= */

function renderMedications() {
    const tbody = $("medicationTableBody");
    if (!tbody) return;

    tbody.replaceChildren();

    const records = read(KEY.medications).slice().reverse();

    if (!records.length) {
        emptyRow(tbody, 6, "No medication records yet.");
        return;
    }

    records.forEach(record => {
        const tr = document.createElement("tr");

        cell(tr, record.patientName);
        cell(tr, record.name);
        cell(tr, record.dose);

        const status = document.createElement("td");
        status.appendChild(badge(record.status));
        tr.appendChild(status);

        cell(tr, record.time);
        cell(tr, dateFormat(record.createdAt));

        tbody.appendChild(tr);
    });
}

function submitMedication(event) {
    event.preventDefault();

    const patient = patientById($("medPatient").value);

    if (!patient) {
        message("medicationMessage", "Select a valid patient.", false);
        return;
    }

    const record = {
        id: makeId(),
        patientId: patient.patientId,
        patientName: patient.name,
        name: $("medName").value.trim(),
        dose: $("medDose").value.trim(),
        status: $("medStatus").value,
        time: $("medTime").value || timeNow(),
        notes: $("medNotes").value.trim(),
        nurseName,
        nurseId,
        createdAt: new Date().toISOString()
    };

    if (!record.name || !record.dose) {
        message("medicationMessage", "Enter the medication and dose.", false);
        return;
    }

    if (addRecord(KEY.medications, record)) {
        $("medicationForm").reset();
        $("medTime").value = timeNow();

        message("medicationMessage", "Medication record saved.");
        renderMedications();
        renderDashboard();
        toast("Medication record saved.");
    }
}


/* =========================================
   EMERGENCY ALERTS
========================================= */

function renderAlerts() {
    const container = $("alertList");
    if (!container) return;

    container.replaceChildren();

    const alerts = read(KEY.alerts).slice().reverse();
    const open = alerts.filter(alert => alert.status !== "Resolved");

    if ($("alertNavCount")) {
        $("alertNavCount").textContent = open.length;
    }

    if (!alerts.length) {
        emptyMessage(container, "No emergency alerts yet.");
        return;
    }

    alerts.forEach(alert => {
        const item = recordItem(
            `${alert.priority || "Routine"} — ${alert.patientName || patientName(alert.patientId)}`,
            `${alert.reason || "No details"} | Patient ID: ${alert.patientId}`,
            `Status: ${alert.status || "Pending"} · ${dateFormat(alert.createdAt)}`
        );

        const status = document.createElement("p");
        status.appendChild(badge(alert.status));
        item.appendChild(status);

        if (alert.response) {
            const response = document.createElement("p");
            response.textContent = "Doctor response: " + alert.response;
            item.appendChild(response);
        }

        container.appendChild(item);
    });
}

function submitAlert(event) {
    event.preventDefault();

    const patient = patientById($("alertPatient").value);

    if (!patient) {
        message("alertMessage", "Select a valid patient.", false);
        return;
    }

    const reason = $("alertReason").value.trim();

    if (!reason) {
        message("alertMessage", "Describe the emergency concern.", false);
        return;
    }

    const doctor = $("alertDoctor").value.trim();
    const record = {
        id: makeId(),
        patientId: patient.patientId,
        patientName: patient.name,
        priority: $("alertPriority").value,
        category: $("alertCategory").value,
        reason: doctor ? `${reason} | Doctor: ${doctor}` : reason,
        status: "Pending",
        createdAt: new Date().toISOString(),
        nurseName,
        nurseId
    };

    if (addRecord(KEY.alerts, record)) {
        $("emergencyForm").reset();
        message("alertMessage", "Alert sent to the shared Doctor Alert Center.");
        renderAlerts();
        renderDashboard();
        toast("Emergency alert submitted.");
    }
}


/* =========================================
   ICU
========================================= */

function renderICU() {
    const list = $("icuPatientList");
    const tbody = $("icuObservationTable");

    const admissions = icuPatients();
    const observations = read(KEY.observations);

    if (list) {
        list.replaceChildren();

        if (!admissions.length) {
            emptyMessage(list, "No ICU patients. Add ICU admissions in Doctor Workspace.");
        }

        admissions.forEach(patient => {
            list.appendChild(recordItem(
                `${patient.patientName || patientName(patient.patientId)} — Bed ${patient.bed || "—"}`,
                `ID: ${patient.patientId} | Support: ${patient.support || "Not specified"}`,
                `Admission: ${patient.admissionDate || "—"}`
            ));
        });
    }

    if (tbody) {
        tbody.replaceChildren();

        if (!observations.length) {
            emptyRow(tbody, 7, "No ICU observations recorded yet.");
        }

        observations.slice().reverse().forEach(record => {
            const tr = document.createElement("tr");

            cell(tr, record.patientName);
            cell(tr, record.spo2);
            cell(tr, record.fio2);
            cell(tr, record.peep);
            cell(tr, record.respiratoryRate);
            cell(tr, record.tidalVolume);
            cell(tr, dateFormat(record.createdAt || record.time));

            tbody.appendChild(tr);
        });
    }

    if ($("icuTotal")) $("icuTotal").textContent = admissions.length;
    if ($("icuObservationTotal")) $("icuObservationTotal").textContent = observations.length;

    if ($("icuAlertTotal")) {
        $("icuAlertTotal").textContent = read(KEY.alerts).filter(alert =>
            alert.status !== "Resolved" &&
            admissions.some(patient => patient.patientId === alert.patientId)
        ).length;
    }

    fillPatientSelect("icuPatient", true);
}

function submitICU(event) {
    event.preventDefault();

    const patient = patientById($("icuPatient").value);

    if (!patient || !icuPatients().some(item =>
        item.patientId === patient.patientId
    )) {
        message("icuMessage", "Select a patient currently admitted to ICU.", false);
        return;
    }

    const record = {
        id: makeId(),
        patientId: patient.patientId,
        patientName: patient.name,
        spo2: $("icuSpo2").value,
        fio2: $("fio2").value,
        peep: $("peep").value,
        respiratoryRate: $("icuRR").value,
        tidalVolume: $("tidalVolume").value,
        heartRate: $("icuHeartRate").value,
        note: $("icuObservationNote").value.trim(),
        nurseName,
        nurseId,
        time: new Date().toISOString(),
        createdAt: new Date().toISOString()
    };

    if (addRecord(KEY.observations, record)) {
        $("icuForm").reset();
        message("icuMessage", "ICU observation saved.");
        renderICU();
        toast("ICU observation recorded.");
    }
}


/* =========================================
   NURSING NOTES
========================================= */

function renderNotes() {
    const container = $("nursingNotesList");
    if (!container) return;

    container.replaceChildren();

    const records = read(KEY.notes).slice().reverse();

    if (!records.length) {
        emptyMessage(container, "No nursing notes yet.");
        return;
    }

    records.forEach(record => {
        const item = recordItem(
            `${record.patientName} — ${record.category}`,
            record.text,
            `${record.nurseName} · ${dateFormat(record.createdAt)}`
        );

        container.appendChild(item);
    });
}

function submitNote(event) {
    event.preventDefault();

    const patient = patientById($("notePatient").value);
    const text = $("nursingNoteText").value.trim();

    if (!patient || !text) {
        message("noteMessage", "Select a patient and enter a note.", false);
        return;
    }

    const record = {
        id: makeId(),
        patientId: patient.patientId,
        patientName: patient.name,
        category: $("noteCategory").value,
        text,
        nurseName,
        nurseId,
        createdAt: new Date().toISOString()
    };

    if (addRecord(KEY.notes, record)) {
        $("nursingNoteForm").reset();
        message("noteMessage", "Nursing note saved.");
        renderNotes();
        toast("Nursing note saved.");
    }
}


/* =========================================
   SHIFT HANDOVER
========================================= */

function renderHandovers() {
    const container = $("handoverList");
    if (!container) return;

    container.replaceChildren();

    const records = read(KEY.handovers).slice().reverse();

    if (!records.length) {
        emptyMessage(container, "No shift handovers recorded yet.");
        return;
    }

    records.forEach(record => {
        const item = recordItem(
            `${record.patientName} — ${record.shift} Shift`,
            `Condition: ${record.condition} | Tasks: ${record.tasks} | Concerns: ${record.concerns || "None entered"}`,
            `${record.nurseName} · ${dateFormat(record.createdAt)}`
        );

        container.appendChild(item);
    });
}

function submitHandover(event) {
    event.preventDefault();

    const patient = patientById($("handoverPatient").value);

    if (!patient) {
        message("handoverMessage", "Select a patient.", false);
        return;
    }

    const condition = $("handoverCondition").value.trim();
    const tasks = $("handoverTasks").value.trim();

    if (!condition || !tasks) {
        message("handoverMessage", "Complete the condition and tasks.", false);
        return;
    }

    const record = {
        id: makeId(),
        patientId: patient.patientId,
        patientName: patient.name,
        shift: $("handoverShift").value,
        condition,
        tasks,
        concerns: $("handoverConcerns").value.trim(),
        nurseName,
        nurseId,
        createdAt: new Date().toISOString()
    };

    if (addRecord(KEY.handovers, record)) {
        $("handoverForm").reset();
        message("handoverMessage", "Handover saved successfully.");
        renderHandovers();
        toast("Shift handover saved.");
    }
}


/* =========================================
   DASHBOARD
========================================= */

function renderDashboard() {
    const allPatients = patients();
    const admissions = icuPatients();
    const medicationRecords = read(KEY.medications);
    const alerts = read(KEY.alerts);

    const pending = medicationRecords.filter(record =>
        ["Pending", "Delayed", "Missed", "Not Given"].includes(record.status)
    );

    const openAlerts = alerts.filter(alert => alert.status !== "Resolved");

    if ($("assignedPatientsCount")) {
        $("assignedPatientsCount").textContent = allPatients.length;
    }

    if ($("icuPatientsCount")) {
        $("icuPatientsCount").textContent = admissions.length;
    }

    if ($("pendingMedicationCount")) {
        $("pendingMedicationCount").textContent = pending.length;
    }

    if ($("openAlertsCount")) {
        $("openAlertsCount").textContent = openAlerts.length;
    }

    const tbody = $("dashboardPatientTable");

    if (tbody) {
        tbody.replaceChildren();

        if (!allPatients.length) {
            emptyRow(tbody, 5, "No patients found. Add patients in Doctor Workspace.");
        }

        allPatients.slice().reverse().slice(0, 5).forEach(patient => {
            const tr = document.createElement("tr");

            cell(tr, patient.name);
            cell(tr, patient.patientId);
            cell(tr, patient.condition);

            const td = document.createElement("td");
            td.appendChild(badge(patient.status));
            tr.appendChild(td);

            cell(tr, patient.age);
            tbody.appendChild(tr);
        });
    }

    const alertBox = $("dashboardAlerts");

    if (alertBox) {
        alertBox.replaceChildren();

        if (!openAlerts.length) {
            emptyMessage(alertBox, "No open emergency alerts.");
        }

        openAlerts.slice().reverse().slice(0, 5).forEach(alert => {
            alertBox.appendChild(recordItem(
                `${alert.priority} — ${alert.patientName}`,
                alert.reason,
                `Status: ${alert.status} · ${dateFormat(alert.createdAt)}`
            ));
        });
    }
}


/* =========================================
   RENDER EVERYTHING
========================================= */

function renderAll() {
    refreshDropdowns();
    renderPatients();
    renderVitals();
    renderMedications();
    renderAlerts();
    renderICU();
    renderNotes();
    renderHandovers();
    renderDashboard();
}


/* =========================================
   FORM AND BUTTON LISTENERS
========================================= */

function setupForms() {
    $("vitalsForm")?.addEventListener("submit", submitVitals);
    $("medicationForm")?.addEventListener("submit", submitMedication);
    $("emergencyForm")?.addEventListener("submit", submitAlert);
    $("icuForm")?.addEventListener("submit", submitICU);
    $("nursingNoteForm")?.addEventListener("submit", submitNote);
    $("handoverForm")?.addEventListener("submit", submitHandover);

    $("patientSearch")?.addEventListener("input", renderPatients);
    $("patientStatusFilter")?.addEventListener("change", renderPatients);

    $("refreshPatientsButton")?.addEventListener("click", () => {
        renderAll();
        toast("Patient list refreshed.");
    });

    $("refreshButton")?.addEventListener("click", renderAll);
    $("refreshAlertsButton")?.addEventListener("click", renderAlerts);

    $("logoutButton")?.addEventListener("click", () => {
        if (!confirm("Are you sure you want to log out?")) return;

        sessionStorage.removeItem(KEY.user);
        localStorage.removeItem(KEY.user);

        window.location.href = "../login.html";
    });
}


/* =========================================
   CROSS-TAB SYNC
========================================= */

window.addEventListener("storage", event => {
    const sharedKeys = Object.values(KEY);

    if (event.key === null || sharedKeys.includes(event.key)) {
        renderAll();
    }
});


/* =========================================
   START APPLICATION
========================================= */

function startNurseWorkspace() {
    setupProfile();
    setupNavigation();
    setupForms();
    renderAll();

    // Refresh shared Doctor/Nurse data periodically.
    setInterval(renderAll, 5000);

    console.log("CareTrack Nurse Workspace is ready.");
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startNurseWorkspace);
} else {
    startNurseWorkspace();
}
