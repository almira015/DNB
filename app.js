const SESSION_KEY = "dnb-session";

const SECTIONS = [
  { id: "office", label: "Office" },
  { id: "it", label: "IT Club" },
  { id: "cultural", label: "Cultural Club" },
  { id: "nss", label: "NSS" },
  { id: "yrc", label: "Youth Red Cross" },
  { id: "sports", label: "Sports" }
];

const ADMINS = {
  office: ["officeadmin", "office123"],
  it: ["itadmin", "it123"],
  cultural: ["culturaladmin", "cultural123"],
  nss: ["nssadmin", "nss123"],
  yrc: ["yrcadmin", "yrc123"],
  sports: ["sportsadmin", "sports123"]
};

const SUPABASE_SETTINGS = window.SUPABASE_CONFIG || {};
const SUPABASE_URL = SUPABASE_SETTINGS.url || "";
const SUPABASE_ANON_KEY = SUPABASE_SETTINGS.anonKey || "";
const NOTICES_TABLE = SUPABASE_SETTINGS.noticesTable || "notices";
const STORAGE_BUCKET = SUPABASE_SETTINGS.storageBucket || "notice-files";

const isSupabaseConfigured = Boolean(
  window.supabase &&
  SUPABASE_URL &&
  SUPABASE_ANON_KEY &&
  !SUPABASE_URL.includes("YOUR_SUPABASE_URL") &&
  !SUPABASE_ANON_KEY.includes("YOUR_SUPABASE_ANON_KEY")
);

const supabase = isSupabaseConfigured
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

let notices = createEmptyNoticeState();
let activeSection = SECTIONS[0].id;

document.addEventListener("DOMContentLoaded", () => {
  void initializeApp();
});

async function initializeApp() {
  const page = document.body.dataset.page;

  if (page === "home") {
    window.location.replace("login.html");
    return;
  }

  clearInvalidSession();

  if (page === "login") {
    initializeLoginPage();
    return;
  }

  if (page === "student-dashboard") {
    await initializeReaderDashboard("student");
    return;
  }

  if (page === "faculty-dashboard") {
    await initializeReaderDashboard("faculty");
    return;
  }

  if (page === "admin-dashboard") {
    await initializeAdminDashboard();
  }
}

function clearInvalidSession() {
  const session = getSession();
  if (!session) {
    return;
  }

  if (session.role === "student" || session.role === "faculty" || session.role === "admin") {
    return;
  }

  localStorage.removeItem(SESSION_KEY);
}

function initializeLoginPage() {
  const roleSelect = document.getElementById("roleSelect");
  const clubField = document.getElementById("clubField");
  const form = document.getElementById("loginForm");
  const errorMessage = document.getElementById("errorMessage");

  const currentSession = getSession();
  if (currentSession) {
    redirectToDashboard(currentSession.role);
    return;
  }

  roleSelect.addEventListener("change", () => {
    const isAdmin = roleSelect.value === "admin";
    clubField.classList.toggle("hidden", !isAdmin);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorMessage.textContent = "";

    if (!ensureSupabaseReady(errorMessage)) {
      return;
    }

    const role = roleSelect.value;
    const club = document.getElementById("clubSelect").value;
    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value.trim();

    if (!role) {
      errorMessage.textContent = "Select a role to continue.";
      return;
    }

    if (role === "admin") {
      const credentials = ADMINS[club];
      if (!club) {
        errorMessage.textContent = "Select an admin section.";
        return;
      }

      if (!credentials || username !== credentials[0] || password !== credentials[1]) {
        errorMessage.textContent = "Invalid admin credentials.";
        return;
      }

      saveSession({ role, username, club });
      redirectToDashboard(role);
      return;
    }

    if (username === "user" && password === "1234") {
      saveSession({ role, username });
      redirectToDashboard(role);
      return;
    }

    errorMessage.textContent = "Invalid login credentials.";
  });
}

async function initializeReaderDashboard(role) {
  const session = requireSession(role);
  if (!session) {
    return;
  }

  document.getElementById("welcomeName").textContent = capitalize(session.username);
  document.getElementById("sectionCount").textContent = String(SECTIONS.length);
  document.getElementById("logoutButton").addEventListener("click", logout);

  buildSectionNav(SECTIONS);
  setNoticeListMessage("Loading notices...", "Fetching the latest updates from Supabase.");

  if (!(await refreshNotices())) {
    return;
  }

  renderNotices();
}

async function initializeAdminDashboard() {
  const session = requireSession("admin");
  if (!session) {
    return;
  }

  const adminSection = getSectionById(session.club);
  activeSection = adminSection.id;

  document.getElementById("welcomeName").textContent = capitalize(session.username);
  document.getElementById("adminSectionLabel").textContent = `Managing ${adminSection.label} notices.`;
  document.getElementById("sectionCount").textContent = "1";
  document.getElementById("dashboardTitle").textContent = `${adminSection.label} Admin Panel`;
  document.getElementById("dashboardSubtitle").textContent = `Create and manage notices for ${adminSection.label}.`;
  document.getElementById("sectionHeading").textContent = `${adminSection.label} Notices`;
  document.getElementById("logoutButton").addEventListener("click", logout);

  buildSectionNav([adminSection]);
  setNoticeListMessage("Loading notices...", "Fetching your section data from Supabase.");

  if (!(await refreshNotices())) {
    return;
  }

  renderNotices();

  document.getElementById("noticeForm").addEventListener("submit", (event) => {
    event.preventDefault();
    void addNotice();
  });
}

function requireSession(expectedRole) {
  const session = getSession();
  if (!session || session.role !== expectedRole) {
    window.location.href = "login.html";
    return null;
  }

  return session;
}

function buildSectionNav(sections) {
  const nav = document.getElementById("sectionNav");
  nav.innerHTML = "";

  sections.forEach((section, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "section-button";
    button.textContent = section.label;

    if (index === 0) {
      activeSection = section.id;
      button.classList.add("active");
    }

    button.addEventListener("click", () => {
      activeSection = section.id;
      nav.querySelectorAll(".section-button").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      renderNotices();
    });

    nav.appendChild(button);
  });
}

function renderNotices() {
  const section = getSectionById(activeSection);
  const list = document.getElementById("noticeList");
  const heading = document.getElementById("sectionHeading");
  const noticeCount = document.getElementById("noticeCount");
  const session = getSession();

  heading.textContent = session.role === "admin" ? `${section.label} Notices` : `${section.label} Updates`;
  noticeCount.textContent = session.role === "admin"
    ? String(notices[activeSection].length)
    : String(getTotalNoticeCount());

  list.innerHTML = "";

  if (!notices[activeSection].length) {
    setNoticeListMessage("No notices yet", `New updates for ${section.label} will appear here.`);
    return;
  }

  notices[activeSection]
    .slice()
    .reverse()
    .forEach((notice) => {
      const card = document.createElement("article");
      card.className = "notice-card";

      const text = notice.text ? `<p>${escapeHtml(notice.text)}</p>` : "<p>Attachment notice</p>";
      const attachment = buildAttachmentMarkup(notice);
      const deleteAction = session.role === "admin"
        ? `<button class="delete-button" type="button" data-id="${notice.id}">Delete</button>`
        : "";

      card.innerHTML = `
        <div class="notice-meta">
          <span>${section.label}</span>
          <span>${formatDate(notice.createdAt)}</span>
        </div>
        ${text}
        ${attachment}
        <div class="notice-actions">
          ${deleteAction}
        </div>
      `;

      list.appendChild(card);
    });

  if (session.role === "admin") {
    list.querySelectorAll(".delete-button").forEach((button) => {
      button.addEventListener("click", () => {
        void deleteNotice(button.dataset.id);
      });
    });
  }
}

function buildAttachmentMarkup(notice) {
  if (!notice.fileUrl) {
    return "";
  }

  if (notice.type && notice.type.startsWith("image/")) {
    return `
      <div class="notice-attachment">
        <img src="${notice.fileUrl}" alt="${escapeAttribute(notice.name || "Notice image")}">
      </div>
      <div class="notice-actions">
        <a class="file-link" href="${notice.fileUrl}" download="${escapeAttribute(notice.name || "attachment")}">Download image</a>
      </div>
    `;
  }

  if (notice.type === "application/pdf") {
    return `
      <div class="notice-actions">
        <a class="file-link" href="${notice.fileUrl}" target="_blank" rel="noopener noreferrer">Open PDF</a>
        <a class="file-link" href="${notice.fileUrl}" download="${escapeAttribute(notice.name || "notice.pdf")}">Download PDF</a>
      </div>
    `;
  }

  return `
    <div class="notice-actions">
      <a class="file-link" href="${notice.fileUrl}" download="${escapeAttribute(notice.name || "attachment")}">Download file</a>
    </div>
  `;
}

async function addNotice() {
  const session = getSession();
  const form = document.getElementById("noticeForm");
  const submitButton = form.querySelector("button[type='submit']");
  const textInput = document.getElementById("noticeInput");
  const fileInput = document.getElementById("fileInput");
  const message = document.getElementById("composerMessage");
  const text = textInput.value.trim();
  const file = fileInput.files[0];

  clearFormMessage(message);

  if (!session || session.role !== "admin") {
    return;
  }

  if (!text && !file) {
    setFormMessage(message, "Add some notice text or choose a file.", "error");
    return;
  }

  if (!ensureSupabaseReady(message)) {
    return;
  }

  setButtonState(submitButton, true, "Publishing...");

  let filePath = null;
  let fileUrl = null;
  let fileType = null;
  let fileName = null;

  if (file) {
    filePath = `${activeSection}/${Date.now()}-${sanitizeFileName(file.name)}`;
    fileType = file.type || "application/octet-stream";
    fileName = file.name;

    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(filePath, file, { upsert: false });

    if (uploadError) {
      setFormMessage(message, uploadError.message, "error");
      setButtonState(submitButton, false, "Publish Notice");
      return;
    }

    const { data: publicUrlData } = supabase.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(filePath);

    fileUrl = publicUrlData.publicUrl;
  }

  const payload = {
    section_id: activeSection,
    text: text || null,
    file_path: filePath,
    file_url: fileUrl,
    file_name: fileName,
    file_type: fileType
  };

  const { error } = await supabase
    .from(NOTICES_TABLE)
    .insert(payload);

  if (error) {
    if (filePath) {
      await supabase.storage.from(STORAGE_BUCKET).remove([filePath]);
    }

    setFormMessage(message, error.message, "error");
    setButtonState(submitButton, false, "Publish Notice");
    return;
  }

  textInput.value = "";
  fileInput.value = "";
  setFormMessage(message, "Notice published to Supabase.", "success");

  await refreshNotices();
  renderNotices();
  setButtonState(submitButton, false, "Publish Notice");
}

async function deleteNotice(noticeId) {
  const message = document.getElementById("composerMessage");
  clearFormMessage(message);

  const notice = notices[activeSection].find((item) => item.id === noticeId);
  if (!notice) {
    setFormMessage(message, "That notice could not be found.", "error");
    return;
  }

  const { error } = await supabase
    .from(NOTICES_TABLE)
    .delete()
    .eq("id", noticeId);

  if (error) {
    setFormMessage(message, error.message, "error");
    return;
  }

  if (notice.filePath) {
    await supabase.storage.from(STORAGE_BUCKET).remove([notice.filePath]);
  }

  setFormMessage(message, "Notice deleted.", "success");
  await refreshNotices();
  renderNotices();
}

async function refreshNotices() {
  if (!ensureSupabaseReady()) {
    setNoticeListMessage("Supabase is not configured", getSupabaseSetupMessage());
    return false;
  }

  const { data, error } = await supabase
    .from(NOTICES_TABLE)
    .select("id, section_id, text, file_path, file_url, file_name, file_type, created_at")
    .order("created_at", { ascending: true });

  if (error) {
    setNoticeListMessage("Could not load notices", error.message);
    return false;
  }

  notices = createEmptyNoticeState();

  data.forEach((record) => {
    if (!notices[record.section_id]) {
      return;
    }

    notices[record.section_id].push({
      id: record.id,
      text: record.text,
      filePath: record.file_path,
      fileUrl: record.file_url,
      name: record.file_name,
      type: record.file_type,
      createdAt: record.created_at
    });
  });

  return true;
}

function redirectToDashboard(role) {
  const map = {
    student: "student-dashboard.html",
    faculty: "faculty-dashboard.html",
    admin: "admin-dashboard.html"
  };

  window.location.href = map[role] || "login.html";
}

function logout() {
  localStorage.removeItem(SESSION_KEY);
  window.location.href = "login.html";
}

function saveSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function getSession() {
  const raw = localStorage.getItem(SESSION_KEY);
  return raw ? JSON.parse(raw) : null;
}

function getSectionById(id) {
  return SECTIONS.find((section) => section.id === id) || SECTIONS[0];
}

function getTotalNoticeCount() {
  return Object.values(notices).reduce((total, current) => total + current.length, 0);
}

function createEmptyNoticeState() {
  return Object.fromEntries(SECTIONS.map((section) => [section.id, []]));
}

function setNoticeListMessage(title, text) {
  const list = document.getElementById("noticeList");
  list.innerHTML = `
    <article class="empty-state">
      <h4>${escapeHtml(title)}</h4>
      <p>${escapeHtml(text)}</p>
    </article>
  `;
}

function setFormMessage(element, text, type) {
  if (!element) {
    return;
  }

  element.textContent = text;
  element.className = `form-message is-${type}`;
}

function clearFormMessage(element) {
  if (!element) {
    return;
  }

  element.textContent = "";
  element.className = "form-message";
}

function setButtonState(button, isBusy, label) {
  button.disabled = isBusy;
  button.textContent = label;
}

function ensureSupabaseReady(surfaceElement) {
  if (supabase) {
    return true;
  }

  if (surfaceElement) {
    surfaceElement.textContent = getSupabaseSetupMessage();
  }

  return false;
}

function getSupabaseSetupMessage() {
  return "Add your Supabase URL and anon key in supabase-config.js, then run the SQL in supabase-setup.sql.";
}

function sanitizeFileName(fileName) {
  return fileName.replace(/[^a-zA-Z0-9.-]/g, "-");
}

function capitalize(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatDate(value) {
  if (!value) {
    return "Recently";
  }

  return new Date(value).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttribute(value) {
  return escapeHtml(value);
}
