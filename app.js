const LEGACY_STORAGE_KEY = "pennywise.transactions.v1";
const LEGACY_BUDGET_KEY = "pennywise.budgets.v1";
const CATEGORIES = {
  income: ["Salary", "Freelance", "Investment", "Gift", "Other"],
  expense: ["Food & drink", "Shopping", "Housing", "Transport", "Bills", "Health", "Entertainment", "Other"],
};

const form = document.querySelector("#transaction-form");
const typeInputs = [...document.querySelectorAll('input[name="type"]')];
const categoryInput = document.querySelector("#category");
const dateInput = document.querySelector("#date");
const amountInput = document.querySelector("#amount");
const noteInput = document.querySelector("#note");
const list = document.querySelector("#transaction-list");
const storageMessage = document.querySelector("#storage-message");
const cancelEditButton = document.querySelector("#cancel-edit");
const submitLabel = document.querySelector("#submit-label");
const monthFilter = document.querySelector("#month-filter");
const periodLabel = document.querySelector("#period-label");
const searchInput = document.querySelector("#transaction-search");
const typeFilter = document.querySelector("#type-filter");
const categoryFilter = document.querySelector("#category-filter");
const categoryChart = document.querySelector("#category-chart");
const chartTotal = document.querySelector("#chart-total");
const themeToggle = document.querySelector("#theme-toggle");
const themeLabel = document.querySelector("#theme-label");
const themeIcon = document.querySelector("#theme-icon");
const budgetForm = document.querySelector("#budget-form");
const budgetAmount = document.querySelector("#budget-amount");
const budgetMessage = document.querySelector("#budget-message");
const budgetProgress = document.querySelector("#budget-progress");
const budgetProgressBar = document.querySelector("#budget-progress-bar");
const budgetMonthLabel = document.querySelector("#budget-month-label");
const removeBudgetButton = document.querySelector("#remove-budget");
const backupFileInput = document.querySelector("#backup-file");
const undoToast = document.querySelector("#undo-toast");
const undoMessage = document.querySelector("#undo-message");
const installButton = document.querySelector("#install-app");
const networkLabel = document.querySelector("#network-label");
const statusDot = document.querySelector("#status-dot");
const authPanel = document.querySelector("#auth-panel");
const authForm = document.querySelector("#auth-form");
const authHeading = document.querySelector("#auth-heading");
const authDescription = document.querySelector("#auth-description");
const authEmailInput = document.querySelector("#auth-email");
const authPasswordInput = document.querySelector("#auth-password");
const confirmPasswordField = document.querySelector("#confirm-password-field");
const confirmPasswordInput = document.querySelector("#confirm-password");
const forgotPasswordButton = document.querySelector("#forgot-password");
const passwordResetForm = document.querySelector("#password-reset-form");
const newPasswordInput = document.querySelector("#new-password");
const confirmNewPasswordInput = document.querySelector("#confirm-new-password");
const authMessage = document.querySelector("#auth-message");
const authSubmit = document.querySelector("#auth-submit");
const backendSetup = document.querySelector("#backend-setup");
const backendConfigForm = document.querySelector("#backend-config-form");
const supabaseUrlInput = document.querySelector("#supabase-url");
const supabasePublicKeyInput = document.querySelector("#supabase-public-key");
const backendConfigMessage = document.querySelector("#backend-config-message");
const accountContent = document.querySelector("#app-content");
const accountTools = document.querySelector("#account-tools");
const accountEmail = document.querySelector("#account-email");
const pushToggle = document.querySelector("#push-toggle");
const THEME_KEY = "pennywise.theme.v1";
const SUPABASE_CONFIG_KEY = "pennywise.supabase-config.v1";
const BACKUP_FORMAT = "pennywise-backup";
const BACKUP_VERSION = 1;
const MAX_BACKUP_SIZE = 10 * 1024 * 1024;
let config = getSupabaseConfig();

const currency = new Intl.NumberFormat(undefined, {
  style: "currency",
  currency: "USD",
});
const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

let transactions = [];
let budgets = {};
let editingId = null;
let activeBudgetMonth = "";
let budgetInputMonth = "";
let undoRecord = null;
let undoTimeout = null;
let installPrompt = null;
let supabaseClient = null;
let currentUser = null;
let authMode = "login";
let passwordRecoveryMode = false;
let accountDataReady = false;
let sessionLoadId = 0;
let loadingUserId = null;
let realtimeChannel = null;
let realtimeRefreshTimer = null;
let realtimeRefreshId = 0;

document.querySelector("#today-label").textContent =
  new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date());
dateInput.value = getLocalDate();
populateCategoryFilter();
initializeTheme();
updateNetworkStatus();
updateCategories(getSelectedType());
render();
initializeAuth();

typeInputs.forEach((input) => {
  input.addEventListener("change", () => {
    updateTypeStyles();
    updateCategories(input.value);
  });
});

monthFilter.addEventListener("change", render);
searchInput.addEventListener("input", render);
typeFilter.addEventListener("change", render);
categoryFilter.addEventListener("change", render);
document.querySelector("#export-csv").addEventListener("click", exportTransactions);
document.querySelector("#export-backup").addEventListener("click", exportBackup);
document.querySelector("#import-backup").addEventListener("click", () => backupFileInput.click());
backupFileInput.addEventListener("change", restoreBackup);
budgetForm.addEventListener("submit", saveMonthlyBudget);
removeBudgetButton.addEventListener("click", removeMonthlyBudget);
document.querySelector("#undo-delete").addEventListener("click", undoDelete);
document.querySelector("#dismiss-toast").addEventListener("click", dismissUndo);
document.querySelectorAll("[data-auth-mode]").forEach((button) => {
  button.addEventListener("click", () => setAuthMode(button.dataset.authMode));
});
authForm.addEventListener("submit", authenticateWithPassword);
forgotPasswordButton.addEventListener("click", requestPasswordReset);
passwordResetForm.addEventListener("submit", saveNewPassword);
document.querySelector("#toggle-auth-password").addEventListener("click", (event) => {
  togglePasswordVisibility(authPasswordInput, event.currentTarget);
});
document.querySelector("#toggle-confirm-password").addEventListener("click", (event) => {
  togglePasswordVisibility(confirmPasswordInput, event.currentTarget);
});
document.querySelector("#toggle-new-password").addEventListener("click", (event) => {
  togglePasswordVisibility(newPasswordInput, event.currentTarget);
});
document.querySelector("#toggle-confirm-new-password").addEventListener("click", (event) => {
  togglePasswordVisibility(confirmNewPasswordInput, event.currentTarget);
});
backendConfigForm.addEventListener("submit", saveBackendConfig);
document.querySelector("#logout-button").addEventListener("click", signOut);
pushToggle.addEventListener("click", togglePushNotifications);
themeToggle.addEventListener("click", () => {
  const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(nextTheme, true);
});
installButton.addEventListener("click", installApp);
window.addEventListener("online", updateNetworkStatus);
window.addEventListener("offline", updateNetworkStatus);
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  installButton.hidden = false;
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  installButton.hidden = true;
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;

  const formData = new FormData(form);
  const amount = Number(formData.get("amount"));
  const transaction = {
    id: editingId || createId(),
    type: String(formData.get("type")),
    amount: Math.round(amount * 100) / 100,
    category: String(formData.get("category")),
    date: String(formData.get("date")),
    note: String(formData.get("note")).trim(),
  };

  if (!isValidTransaction(transaction)) {
    showStorageMessage("Enter a valid amount, category, and date before saving.");
    return;
  }
  if (editingId && !transactions.some((item) => item.id === editingId)) {
    showStorageMessage("That transaction is no longer available to edit.");
    resetForm();
    return;
  }

  await saveTransaction(transaction);
});

cancelEditButton.addEventListener("click", resetForm);

list.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const transaction = transactions.find((item) => item.id === button.dataset.id);
  if (!transaction) return;

  if (button.dataset.action === "edit") {
    startEditing(transaction);
    return;
  }

  if (button.dataset.action === "delete") {
    button.disabled = true;
    const originalIndex = transactions.indexOf(transaction);
    if (await deleteTransaction(transaction.id)) {
      if (editingId === transaction.id) resetForm();
      render();
      showUndo(transaction, originalIndex);
    }
    button.disabled = false;
  }
});

async function initializeAuth() {
  if (!isValidSupabaseConfig(config)) {
    backendSetup.hidden = false;
    document.querySelector(".auth-modes").hidden = true;
    authForm.hidden = true;
    passwordResetForm.hidden = true;
    forgotPasswordButton.hidden = true;
    supabaseUrlInput.value = isValidSupabaseUrl(config.supabaseUrl) ? config.supabaseUrl : "";
    supabasePublicKeyInput.value = "";
    authSubmit.disabled = true;
    setAuthMessage("");
    backendConfigMessage.textContent = "";
    return;
  }

  backendSetup.hidden = true;
  document.querySelector(".auth-modes").hidden = false;
  setAuthMode("login");
  authSubmit.disabled = false;
  backendConfigMessage.textContent = "";
  if (!window.supabase?.createClient) {
    setAuthMessage("The account service could not load. Check your internet connection and reload.", true);
    authSubmit.disabled = true;
    return;
  }

  supabaseClient = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      passwordRecoveryMode = true;
      window.setTimeout(showPasswordResetForm, 0);
      return;
    }
    if (passwordRecoveryMode) return;
    window.setTimeout(() => {
      void applySession(session);
    }, 0);
  });

  try {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    if (passwordRecoveryMode) showPasswordResetForm();
    else await applySession(data.session);
  } catch (error) {
    setAuthMessage("PennyWise could not restore your sign-in session. Check your connection and try again.", true);
    console.error("PennyWise could not initialize authentication:", error);
  }
}

function getSupabaseConfig() {
  const projectConfig = window.PENNYWISE_CONFIG || {};
  if (isValidSupabaseConfig(projectConfig)) return projectConfig;
  try {
    const savedConfig = JSON.parse(localStorage.getItem(SUPABASE_CONFIG_KEY) || "null");
    if (isValidSupabaseConfig(savedConfig)) {
      return { ...projectConfig, ...savedConfig };
    }
  } catch (error) {
    console.error("PennyWise could not read saved project settings:", error);
  }
  return projectConfig;
}

function isValidSupabaseUrl(value) {
  return typeof value === "string"
    && /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(value)
    && !value.includes("YOUR-");
}

function isValidSupabaseConfig(value) {
  return value !== null
    && typeof value === "object"
    && isValidSupabaseUrl(value.supabaseUrl)
    && typeof value.supabaseAnonKey === "string"
    && value.supabaseAnonKey.length > 20
    && !value.supabaseAnonKey.includes("YOUR_")
    && !isServiceRoleKey(value.supabaseAnonKey);
}

async function saveBackendConfig(event) {
  event.preventDefault();
  const nextConfig = {
    ...config,
    supabaseUrl: supabaseUrlInput.value.trim().replace(/\/+$/, ""),
    supabaseAnonKey: supabasePublicKeyInput.value.trim(),
  };
  if (!isValidSupabaseConfig(nextConfig)) {
    backendConfigMessage.textContent = "Enter a valid Supabase project URL and its public anon/publishable key. Secret/service-role keys are rejected.";
    return;
  }
  try {
    localStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify(nextConfig));
  } catch (error) {
    backendConfigMessage.textContent = "Project settings could not be saved in this browser. Check storage permissions and try again.";
    console.error("PennyWise could not save Supabase project settings:", error);
    return;
  }
  config = nextConfig;
  backendConfigMessage.textContent = "";
  setAuthMode("login");
  await initializeAuth();
}

function isServiceRoleKey(key) {
  if (key.startsWith("sb_secret_")) return true;
  const parts = key.split(".");
  if (parts.length !== 3) return false;
  try {
    const tokenPayload = parts[1];
    const base64 = tokenPayload.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(base64 + "=".repeat((4 - base64.length % 4) % 4)));
    return payload.role === "service_role";
  } catch {
    return true;
  }
}

function setAuthMode(mode) {
  if (mode !== "login" && mode !== "register") return;
  authMode = mode;
  const registering = mode === "register";
  document.querySelectorAll("[data-auth-mode]").forEach((button) => {
    const selected = button.dataset.authMode === mode;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  document.querySelector(".auth-modes").hidden = false;
  authHeading.textContent = "Your finances, wherever you are.";
  authDescription.textContent = registering
    ? "Create your PennyWise account with an email and password."
    : "Sign in to securely access and sync your finances.";
  authForm.hidden = false;
  passwordResetForm.hidden = true;
  forgotPasswordButton.hidden = registering;
  confirmPasswordField.hidden = !registering;
  confirmPasswordInput.required = registering;
  authPasswordInput.autocomplete = registering ? "new-password" : "current-password";
  authSubmit.textContent = registering ? "Create account" : "Log in";
  authPasswordInput.value = "";
  confirmPasswordInput.value = "";
  setPasswordVisibility(authPasswordInput, document.querySelector("#toggle-auth-password"), false);
  setPasswordVisibility(confirmPasswordInput, document.querySelector("#toggle-confirm-password"), false);
  setAuthMessage("");
}

async function authenticateWithPassword(event) {
  event.preventDefault();
  if (!supabaseClient) {
    setAuthMessage("Account service is not configured yet.", true);
    return;
  }
  if (!authForm.reportValidity()) return;
  if (window.location.protocol === "file:") {
    setAuthMessage("Open PennyWise on localhost or HTTPS to use account features.", true);
    return;
  }

  const email = authEmailInput.value.trim().toLowerCase();
  const password = authPasswordInput.value;
  if (authMode === "register" && password !== confirmPasswordInput.value) {
    setAuthMessage("The passwords do not match.", true);
    return;
  }
  authSubmit.disabled = true;
  setAuthMessage(authMode === "register" ? "Creating your account…" : "Signing in…");
  try {
    const { data, error } = authMode === "register"
      ? await supabaseClient.auth.signUp({ email, password })
      : await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
    if (authMode === "register" && !data.session) {
      setAuthMode("login");
      authEmailInput.value = email;
      setAuthMessage("Your account was created, but email confirmation is still enabled in Supabase. To skip email verification, turn off Confirm email in Authentication → Providers → Email, then log in.", true);
      return;
    }
    if (!data.session) {
      setAuthMessage("Supabase did not start a sign-in session. Check the email confirmation setting and try again.", true);
      return;
    }
    authForm.reset();
    await applySession(data.session);
  } catch (error) {
    setAuthMessage(error.message || "We could not authenticate your account. Check your details and try again.", true);
    console.error("PennyWise password authentication failed:", error);
  } finally {
    authSubmit.disabled = false;
  }
}

async function requestPasswordReset() {
  if (!supabaseClient) {
    setAuthMessage("Account service is not configured yet.", true);
    return;
  }
  if (window.location.protocol === "file:") {
    setAuthMessage("Open PennyWise on localhost or HTTPS to request a password reset.", true);
    return;
  }
  if (!authEmailInput.reportValidity()) return;
  const email = authEmailInput.value.trim().toLowerCase();
  forgotPasswordButton.disabled = true;
  setAuthMessage("Requesting a password reset link…");
  try {
    const redirectUrl = new URL(window.location.href);
    redirectUrl.search = "";
    redirectUrl.hash = "";
    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
      redirectTo: redirectUrl.href,
    });
    if (error) throw error;
    setAuthMessage("If an account exists for that email, Supabase will send a secure password reset link. Check your inbox and spam folder.");
  } catch (error) {
    setAuthMessage(error.message || "Could not request a password reset. Check your connection and try again.", true);
    console.error("PennyWise could not request a password reset:", error);
  } finally {
    forgotPasswordButton.disabled = false;
  }
}

function showPasswordResetForm() {
  passwordRecoveryMode = true;
  authPanel.hidden = false;
  accountContent.hidden = true;
  accountTools.hidden = true;
  document.querySelector(".auth-modes").hidden = true;
  authForm.hidden = true;
  forgotPasswordButton.hidden = true;
  passwordResetForm.hidden = false;
  authHeading.textContent = "Set a new password";
  authDescription.textContent = "Choose a new password to secure your PennyWise account.";
  newPasswordInput.value = "";
  confirmNewPasswordInput.value = "";
  setPasswordVisibility(newPasswordInput, document.querySelector("#toggle-new-password"), false);
  setPasswordVisibility(confirmNewPasswordInput, document.querySelector("#toggle-confirm-new-password"), false);
  setAuthMessage("");
  newPasswordInput.focus();
}

async function saveNewPassword(event) {
  event.preventDefault();
  if (!supabaseClient || !passwordRecoveryMode || !passwordResetForm.reportValidity()) return;
  if (newPasswordInput.value !== confirmNewPasswordInput.value) {
    setAuthMessage("The new passwords do not match.", true);
    return;
  }
  const saveButton = document.querySelector("#save-new-password");
  saveButton.disabled = true;
  setAuthMessage("Updating your password…");
  try {
    const { error } = await supabaseClient.auth.updateUser({ password: newPasswordInput.value });
    if (error) throw error;
    passwordRecoveryMode = false;
    const { data, error: sessionError } = await supabaseClient.auth.getSession();
    if (sessionError) throw sessionError;
    if (data.session) {
      await applySession(data.session);
    } else {
      passwordResetForm.hidden = true;
      setAuthMode("login");
      setAuthMessage("Password updated. You can now log in with your new password.");
    }
  } catch (error) {
    setAuthMessage(error.message || "Could not update your password. Request a new reset link and try again.", true);
    console.error("PennyWise could not update a password:", error);
  } finally {
    saveButton.disabled = false;
  }
}

function togglePasswordVisibility(input, button) {
  setPasswordVisibility(input, button, input.type === "password");
}

function setPasswordVisibility(input, button, visible) {
  input.type = visible ? "text" : "password";
  button.textContent = visible ? "Hide" : "Show";
  button.setAttribute("aria-label", `${visible ? "Hide" : "Show"} ${input.id.replace(/-/g, " ")}`);
  button.setAttribute("aria-pressed", String(visible));
}

async function applySession(session) {
  const nextUser = session?.user || null;
  if (currentUser?.id === nextUser?.id
    && (accountDataReady || loadingUserId === nextUser?.id)) return;
  const loadId = ++sessionLoadId;
  currentUser = nextUser;
  loadingUserId = currentUser?.id || null;
  accountDataReady = false;
  authPanel.hidden = Boolean(currentUser);
  accountContent.hidden = !currentUser;
  accountTools.hidden = !currentUser;

  if (!currentUser) {
    loadingUserId = null;
    realtimeRefreshId += 1;
    if (realtimeRefreshTimer !== null) window.clearTimeout(realtimeRefreshTimer);
    realtimeRefreshTimer = null;
    if (realtimeChannel) {
      void supabaseClient?.removeChannel(realtimeChannel);
      realtimeChannel = null;
    }
    transactions = [];
    budgets = {};
    passwordRecoveryMode = false;
    passwordResetForm.hidden = true;
    setAuthMode("login");
    dismissUndo();
    resetForm();
    render();
    updateNetworkStatus();
    return;
  }

  accountEmail.textContent = currentUser.email || "Signed in";
  storageMessage.hidden = true;
  try {
    const { transactions: loadedTransactions, budgets: loadedBudgets } =
      await fetchAccountData(currentUser.id);
    if (loadId !== sessionLoadId) return;
    transactions = loadedTransactions;
    budgets = loadedBudgets;
    accountDataReady = true;
    loadingUserId = null;
    render();
    await offerLegacyImport(currentUser.id);
    subscribeToAccountChanges(currentUser.id);
    await updatePushButton();
    updateNetworkStatus();
  } catch (error) {
    if (loadId !== sessionLoadId) return;
    loadingUserId = null;
    updateNetworkStatus();
    showStorageMessage("Could not load your account data. Check your connection and Supabase setup, then reload.");
    console.error("PennyWise could not load account data:", error);
  }
}

function subscribeToAccountChanges(userId) {
  if (realtimeChannel) void supabaseClient.removeChannel(realtimeChannel);
  realtimeChannel = supabaseClient
    .channel(`pennywise-account-${userId}`)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "transactions",
      filter: `user_id=eq.${userId}`,
    }, () => scheduleAccountRefresh(userId))
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "monthly_budgets",
      filter: `user_id=eq.${userId}`,
    }, () => scheduleAccountRefresh(userId))
    .subscribe((status) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        showStorageMessage("Live sync paused. Reload PennyWise or check your Realtime settings.");
        console.error("PennyWise Realtime subscription status:", status);
      }
    });
}

function scheduleAccountRefresh(userId) {
  if (realtimeRefreshTimer !== null) window.clearTimeout(realtimeRefreshTimer);
  realtimeRefreshTimer = window.setTimeout(() => {
    realtimeRefreshTimer = null;
    void refreshAccountData(userId);
  }, 100);
}

async function refreshAccountData(userId) {
  const refreshId = ++realtimeRefreshId;
  try {
    const data = await fetchAccountData(userId);
    if (refreshId !== realtimeRefreshId || currentUser?.id !== userId || !accountDataReady) return;
    transactions = data.transactions;
    budgets = data.budgets;
    render();
  } catch (error) {
    showStorageMessage("PennyWise could not refresh synced data. Check your connection.");
    console.error("PennyWise could not refresh account data:", error);
  }
}

async function fetchAccountData(userId) {
  const [transactionResult, budgetResult] = await Promise.all([
    supabaseClient.from("transactions").select("id,type,amount,category,date,note").eq("user_id", userId),
    supabaseClient.from("monthly_budgets").select("month,amount").eq("user_id", userId),
  ]);
  if (transactionResult.error) throw transactionResult.error;
  if (budgetResult.error) throw budgetResult.error;

  return {
    transactions: transactionResult.data.map(mapTransaction),
    budgets: Object.fromEntries(budgetResult.data.map((item) => [item.month, Number(item.amount)])),
  };
}

function mapTransaction(row) {
  return {
    id: String(row.id),
    type: row.type,
    amount: Number(row.amount),
    category: row.category,
    date: row.date,
    note: row.note || "",
  };
}

async function offerLegacyImport(userId) {
  let localTransactions;
  let localBudgets;
  try {
    localTransactions = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) || "[]");
    localBudgets = JSON.parse(localStorage.getItem(LEGACY_BUDGET_KEY) || "{}");
  } catch (error) {
    showStorageMessage("Older browser data could not be read for import and was left untouched.");
    console.error("PennyWise could not read local data for import:", error);
    return;
  }
  const validTransactions = Array.isArray(localTransactions) && localTransactions.every(isValidTransaction);
  const validBudgets = localBudgets && typeof localBudgets === "object" && !Array.isArray(localBudgets)
    && Object.entries(localBudgets).every(([month, amount]) =>
      isValidMonth(month) && Number.isFinite(amount) && amount > 0);
  if (!validTransactions || !validBudgets) {
    const hasLocalData = (Array.isArray(localTransactions) && localTransactions.length > 0)
      || (localBudgets && typeof localBudgets === "object" && Object.keys(localBudgets).length > 0);
    if (hasLocalData) {
      showStorageMessage("Older browser data has an invalid format and was left untouched.");
    }
    return;
  }
  if (localTransactions.length === 0 && Object.keys(localBudgets).length === 0) return;
  const shouldImport = window.confirm(
    `Merge ${localTransactions.length} older transaction${localTransactions.length === 1 ? "" : "s"} and ${Object.keys(localBudgets).length} budget${Object.keys(localBudgets).length === 1 ? "" : "s"} into your account? Existing account transactions stay; existing account budgets take priority. The browser copy is kept unless the import succeeds.`,
  );
  if (!shouldImport) return;

  const importedTransactions = localTransactions.map((item) => ({
    ...item,
    id: isUuid(item.id) ? item.id : createId(),
  }));
  const { error } = await supabaseClient.rpc("merge_legacy_data", {
    p_transactions: importedTransactions,
    p_budgets: Object.entries(localBudgets).map(([month, amount]) => ({ month, amount })),
  });
  if (error) {
    showStorageMessage("Older data could not be imported. Your browser copy is still available.");
    console.error("PennyWise could not import older local data:", error);
    return;
  }
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    localStorage.removeItem(LEGACY_BUDGET_KEY);
  } catch (error) {
    console.error("PennyWise could not clean up migrated browser data:", error);
  }
  const data = await fetchAccountData(userId);
  transactions = data.transactions;
  budgets = data.budgets;
  render();
  showStorageMessage("Older transactions and budgets were imported to your account.");
}

async function signOut() {
  if (!supabaseClient) return;
  let subscriptionCleanupFailed = false;
  if ("serviceWorker" in navigator && "PushManager" in window) {
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        const { error: deleteError } = await supabaseClient.from("push_subscriptions").delete()
          .eq("endpoint", subscription.endpoint).eq("user_id", currentUser.id);
        if (deleteError) {
          subscriptionCleanupFailed = true;
          console.error("PennyWise could not remove the account push subscription:", deleteError);
        }
        const unsubscribed = await subscription.unsubscribe();
        if (!unsubscribed) subscriptionCleanupFailed = true;
      }
    } catch (error) {
      subscriptionCleanupFailed = true;
      console.error("PennyWise could not clean up push notifications during sign-out:", error);
    }
  }
  const { error } = await supabaseClient.auth.signOut();
  if (error) {
    showStorageMessage("Could not sign out. Check your connection and try again.");
    console.error("PennyWise could not sign out:", error);
  } else if (subscriptionCleanupFailed) {
    window.setTimeout(() => {
      if (!currentUser) {
        setAuthMessage("You are signed out, but push notifications may need to be removed in browser settings.", true);
      }
    }, 0);
  }
}

function setAuthMessage(message, isError) {
  authMessage.textContent = message;
  authMessage.classList.toggle("error", Boolean(isError));
}

function showUndo(transaction, index) {
  dismissUndo();
  undoRecord = { transaction, index };
  undoMessage.textContent = `${transaction.note || transaction.category} deleted.`;
  undoToast.hidden = false;
  undoTimeout = window.setTimeout(dismissUndo, 8000);
}

function dismissUndo() {
  if (undoTimeout !== null) window.clearTimeout(undoTimeout);
  undoTimeout = null;
  undoRecord = null;
  undoToast.hidden = true;
}

async function undoDelete() {
  if (!undoRecord || transactions.some((item) => item.id === undoRecord.transaction.id)) {
    dismissUndo();
    return;
  }

  const { error } = await supabaseClient.from("transactions").insert({
    ...undoRecord.transaction,
    user_id: currentUser.id,
  });
  if (error) {
    showStorageMessage("The deleted transaction could not be restored. Check your connection and try again.");
    console.error("PennyWise could not undo a transaction deletion:", error);
    return;
  }
  const restored = [...transactions];
  restored.splice(Math.min(undoRecord.index, restored.length), 0, undoRecord.transaction);
  transactions = restored;
  if (accountDataReady) {
    dismissUndo();
    render();
  }
}

async function saveTransaction(transaction) {
  if (!accountDataReady || !navigator.onLine) {
    showStorageMessage("Connect to the internet before saving account transactions.");
    return;
  }
  const isEditing = Boolean(editingId);
  const query = isEditing
    ? supabaseClient.from("transactions").update({
      type: transaction.type,
      amount: transaction.amount,
      category: transaction.category,
      date: transaction.date,
      note: transaction.note,
    }).eq("id", editingId).eq("user_id", currentUser.id).select("id,type,amount,category,date,note").single()
    : supabaseClient.from("transactions").insert({
      ...transaction,
      user_id: currentUser.id,
    }).select("id,type,amount,category,date,note").single();
  const { data, error } = await query;
  if (error) {
    showStorageMessage("Your transaction could not be saved. Check your connection and try again.");
    console.error("PennyWise could not save a transaction:", error);
    return;
  }

  const saved = mapTransaction(data);
  transactions = isEditing
    ? transactions.map((item) => item.id === saved.id ? saved : item)
    : [saved, ...transactions];
  dismissUndo();
  resetForm();
  storageMessage.hidden = true;
  render();
  if (transaction.type === "expense") void maybeNotifyBudget(transaction.date.slice(0, 7));
}

async function maybeNotifyBudget(month) {
  if (!currentUser || !("Notification" in window) || Notification.permission !== "granted"
    || !config.vapidPublicKey || config.vapidPublicKey.includes("YOUR_")) return;
  try {
    const { error } = await supabaseClient.functions.invoke("send-push", {
      body: { type: "budget-check", month },
    });
    if (error) console.error("PennyWise could not check the budget notification:", error);
  } catch (error) {
    console.error("PennyWise could not reach the budget notification service:", error);
  }
}

async function deleteTransaction(id) {
  if (!accountDataReady || !navigator.onLine) {
    showStorageMessage("Connect to the internet before deleting account transactions.");
    return false;
  }
  const { data, error } = await supabaseClient.from("transactions")
    .delete().eq("id", id).eq("user_id", currentUser.id).select("id");
  if (error) {
    showStorageMessage("The transaction could not be deleted. Check your connection and try again.");
    console.error("PennyWise could not delete a transaction:", error);
    return false;
  }
  if (!data.length) {
    showStorageMessage("That transaction is no longer available.");
    return false;
  }
  transactions = transactions.filter((item) => item.id !== id);
  return true;
}

async function saveMonthlyBudget(event) {
  event.preventDefault();
  if (!budgetForm.reportValidity()) return;

  const amount = Number(budgetAmount.value);
  if (!activeBudgetMonth || !Number.isFinite(amount) || amount <= 0) {
    showStorageMessage("Enter a positive monthly budget.");
    return;
  }
  if (!accountDataReady || !navigator.onLine) {
    showStorageMessage("Connect to the internet before saving account budgets.");
    return;
  }
  const roundedAmount = Math.round(amount * 100) / 100;
  const { error } = await supabaseClient.from("monthly_budgets").upsert({
    user_id: currentUser.id,
    month: activeBudgetMonth,
    amount: roundedAmount,
  }, { onConflict: "user_id,month" });
  if (error) {
    showStorageMessage("The budget could not be saved. Check your connection and try again.");
    console.error("PennyWise could not save a budget:", error);
    return;
  }
  budgets = { ...budgets, [activeBudgetMonth]: roundedAmount };
  storageMessage.hidden = true;
  render();
  void maybeNotifyBudget(activeBudgetMonth);
}

async function removeMonthlyBudget() {
  if (!activeBudgetMonth || !Object.prototype.hasOwnProperty.call(budgets, activeBudgetMonth)) return;
  if (!accountDataReady || !navigator.onLine) {
    showStorageMessage("Connect to the internet before removing account budgets.");
    return;
  }
  const { error } = await supabaseClient.from("monthly_budgets").delete()
    .eq("user_id", currentUser.id).eq("month", activeBudgetMonth);
  if (error) {
    showStorageMessage("The budget could not be removed. Check your connection and try again.");
    console.error("PennyWise could not remove a budget:", error);
    return;
  }
  budgets = { ...budgets };
  delete budgets[activeBudgetMonth];
  budgetInputMonth = "";
  storageMessage.hidden = true;
  render();
}

function renderBudget() {
  const month = monthFilter.value === "all"
    ? getLocalDate().slice(0, 7)
    : monthFilter.value;
  activeBudgetMonth = month;
  budgetMonthLabel.textContent = formatMonth(month);
  if (budgetInputMonth !== month) {
    budgetAmount.value = budgets[month] ? budgets[month].toFixed(2) : "";
    budgetInputMonth = month;
  }

  const spent = transactions
    .filter((item) => item.type === "expense" && item.date.slice(0, 7) === month)
    .reduce((total, item) => total + item.amount, 0);
  const limit = budgets[month];
  removeBudgetButton.hidden = !limit;
  if (!limit) {
    budgetMessage.textContent = `${currency.format(spent)} spent in ${formatMonth(month)}. Set a limit to track progress.`;
    budgetProgress.hidden = true;
    return;
  }

  const remaining = limit - spent;
  const percentUsed = Math.round((spent / limit) * 100);
  budgetProgress.hidden = false;
  budgetProgress.setAttribute("aria-valuenow", String(Math.min(percentUsed, 100)));
  budgetProgress.setAttribute("aria-valuetext", `${percentUsed}% of budget used`);
  budgetProgressBar.style.width = `${Math.min(percentUsed, 100)}%`;
  budgetProgressBar.classList.toggle("over-budget", remaining < 0);
  budgetMessage.textContent = remaining >= 0
    ? `${currency.format(spent)} spent of ${currency.format(limit)} · ${currency.format(remaining)} remaining`
    : `Over budget by ${currency.format(Math.abs(remaining))} · ${currency.format(spent)} spent`;
}

function isValidTransaction(item) {
  return item !== null
    && typeof item === "object"
    && typeof item.id === "string"
    && (item.type === "income" || item.type === "expense")
    && Number.isFinite(item.amount)
    && item.amount > 0
    && typeof item.category === "string"
    && item.category.length > 0
    && typeof item.date === "string"
    && isValidDate(item.date)
    && typeof item.note === "string";
}

function isValidDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function render() {
  updateMonthOptions();
  const selectedMonth = monthFilter.value;
  const periodTransactions = selectedMonth === "all"
    ? transactions
    : transactions.filter((item) => item.date.slice(0, 7) === selectedMonth);
  const income = periodTransactions
    .filter((item) => item.type === "income")
    .reduce((total, item) => total + item.amount, 0);
  const expenses = periodTransactions
    .filter((item) => item.type === "expense")
    .reduce((total, item) => total + item.amount, 0);

  renderBudget();
  document.querySelector("#balance-total").textContent = currency.format(income - expenses);
  document.querySelector("#income-total").textContent = currency.format(income);
  document.querySelector("#expense-total").textContent = currency.format(expenses);
  periodLabel.textContent = selectedMonth === "all"
    ? "Showing all transactions"
    : `Showing transactions for ${formatMonth(selectedMonth)}`;
  renderCategoryChart(periodTransactions, expenses);

  const visibleTransactions = getVisibleTransactions(periodTransactions);
  const filtersActive = searchInput.value.trim()
    || typeFilter.value !== "all"
    || categoryFilter.value !== "all";
  document.querySelector("#transaction-count").textContent = filtersActive
    ? `${visibleTransactions.length} of ${periodTransactions.length} shown`
    : `${periodTransactions.length} ${periodTransactions.length === 1 ? "entry" : "entries"}`;

  if (transactions.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon" aria-hidden="true">✳</span>
        <strong>Your story starts here</strong>
        <p>Add your first income or expense and it’ll show up here.</p>
      </div>`;
    return;
  }

  if (visibleTransactions.length === 0) {
    list.innerHTML = `
      <div class="empty-state filtered-empty">
        <span class="empty-icon" aria-hidden="true">⌕</span>
        <strong>No matching transactions</strong>
        <p>Try a different month, search, or filter.</p>
      </div>`;
    return;
  }

  const sorted = [...visibleTransactions].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  list.innerHTML = sorted.map((item) => `
    <article class="transaction-row">
      <div class="transaction-main">
        <span class="category-mark ${item.type}" aria-hidden="true">${getCategoryIcon(item.category, item.type)}</span>
        <div class="transaction-info">
          <p class="transaction-title">${escapeHTML(item.note || item.category)}</p>
          <p class="transaction-meta">${escapeHTML(item.category)} · ${dateFormatter.format(new Date(`${item.date}T00:00:00`))}</p>
        </div>
      </div>
      <span class="transaction-value ${item.type}">${item.type === "income" ? "+" : "−"}${currency.format(item.amount)}</span>
      <div class="transaction-actions">
        <button class="icon-button" type="button" data-action="edit" data-id="${escapeHTML(item.id)}" aria-label="Edit ${escapeHTML(item.note || item.category)}">
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m10.9 2.8 2.3 2.3M3 13l2.4-.5 7.2-7.2a1.6 1.6 0 0 0-2.3-2.3l-7.2 7.2L3 13Z" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <button class="icon-button delete" type="button" data-action="delete" data-id="${escapeHTML(item.id)}" aria-label="Delete ${escapeHTML(item.note || item.category)}">
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 4.5h9M6 4.5V3h4v1.5m1.5 0-.5 8h-6l-.5-8M6.5 7v3.5m3-3.5v3.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
      </div>
    </article>`).join("");
}

function getVisibleTransactions(periodTransactions) {
  const query = searchInput.value.trim().toLocaleLowerCase();
  return periodTransactions.filter((item) => {
    const matchesQuery = !query
      || item.category.toLocaleLowerCase().includes(query)
      || item.note.toLocaleLowerCase().includes(query);
    const matchesType = typeFilter.value === "all" || item.type === typeFilter.value;
    const matchesCategory = categoryFilter.value === "all" || item.category === categoryFilter.value;
    return matchesQuery && matchesType && matchesCategory;
  });
}

function renderCategoryChart(periodTransactions, totalExpenses) {
  const totals = new Map();
  periodTransactions
    .filter((item) => item.type === "expense")
    .forEach((item) => totals.set(item.category, (totals.get(item.category) || 0) + item.amount));

  chartTotal.textContent = `Total ${currency.format(totalExpenses)}`;
  const categories = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  if (categories.length === 0) {
    categoryChart.innerHTML = '<p class="chart-empty">No expenses in this period yet.</p>';
    return;
  }

  const maximum = categories[0][1];
  categoryChart.innerHTML = categories.map(([category, amount], index) => {
    const width = maximum > 0 ? (amount / maximum) * 100 : 0;
    const share = totalExpenses > 0 ? Math.round((amount / totalExpenses) * 100) : 0;
    const hue = 145 + (index * 27) % 120;
    return `
      <div class="chart-row">
        <div class="chart-row-heading">
          <span>${escapeHTML(category)} <small>${share}%</small></span>
          <strong>${currency.format(amount)}</strong>
        </div>
        <div class="chart-track" role="img" aria-label="${escapeHTML(category)}: ${share}% of expenses">
          <span style="width:${width}%;--bar-color:hsl(${hue} 42% 48%)"></span>
        </div>
      </div>`;
  }).join("");
}

function populateCategoryFilter() {
  const categories = [...new Set([...CATEGORIES.income, ...CATEGORIES.expense])].sort();
  categoryFilter.replaceChildren(
    new Option("All categories", "all"),
    ...categories.map((category) => new Option(category, category)),
  );
}

function updateMonthOptions() {
  const selectedMonth = monthFilter.value || "all";
  const months = new Set(transactions.map((item) => item.date.slice(0, 7)));
  Object.keys(budgets).forEach((month) => months.add(month));
  months.add(getLocalDate().slice(0, 7));
  if (isValidMonth(selectedMonth)) months.add(selectedMonth);

  const options = [new Option("All time", "all")];
  [...months].sort((a, b) => b.localeCompare(a))
    .forEach((month) => options.push(new Option(formatMonth(month), month)));
  monthFilter.replaceChildren(...options);
  monthFilter.value = months.has(selectedMonth) ? selectedMonth : "all";
}

function formatMonth(month) {
  return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" })
    .format(new Date(`${month}-01T12:00:00`));
}

function isValidMonth(month) {
  return typeof month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

function exportTransactions() {
  const periodTransactions = monthFilter.value === "all"
    ? transactions
    : transactions.filter((item) => item.date.slice(0, 7) === monthFilter.value);
  const visibleTransactions = getVisibleTransactions(periodTransactions);
  if (visibleTransactions.length === 0) {
    showStorageMessage("There are no matching transactions to export.");
    return;
  }

  const rows = [
    ["Date", "Type", "Category", "Note", "Amount"],
    ...visibleTransactions.map((item) => [item.date, item.type, item.category, item.note, item.amount.toFixed(2)]),
  ];
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  downloadBlob(blob, `pennywise-${monthFilter.value === "all" ? "all-time" : monthFilter.value}.csv`);
  storageMessage.hidden = true;
}

function csvCell(value) {
  let text = String(value);
  if (/^[\t\r ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function exportBackup() {
  if (!accountDataReady) {
    showStorageMessage("Your account data is not fully loaded, so a complete backup is unavailable.");
    return;
  }
  const backup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    transactions,
    budgets,
    theme: document.documentElement.dataset.theme === "dark" ? "dark" : "light",
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  downloadBlob(blob, `pennywise-backup-${getLocalDate()}.json`);
  storageMessage.hidden = true;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

async function restoreBackup(event) {
  const file = event.currentTarget.files[0];
  if (!file) return;

  try {
    if (file.size > MAX_BACKUP_SIZE) throw new Error("The backup file must be smaller than 10 MB.");
    const backup = validateBackup(JSON.parse(await file.text()));
    const count = backup.transactions.length;
    if (!window.confirm(`Restore ${count} transaction${count === 1 ? "" : "s"} and budgets? This replaces the current account data.`)) return;
    await restoreBackupData(backup);
  } catch (error) {
    showStorageMessage(`Backup could not be restored: ${error.message || "Invalid file."}`);
    console.error("PennyWise could not restore the backup:", error);
  } finally {
    backupFileInput.value = "";
  }
}

function validateBackup(data) {
  if (!data || typeof data !== "object" || data.format !== BACKUP_FORMAT || data.version !== BACKUP_VERSION) {
    throw new Error("This is not a supported PennyWise backup.");
  }
  if (!Array.isArray(data.transactions) || !data.transactions.every(isValidTransaction)) {
    throw new Error("The backup contains invalid transactions.");
  }
  const ids = data.transactions.map((item) => item.id);
  if (new Set(ids).size !== ids.length) throw new Error("The backup contains duplicate transaction IDs.");
  if (!data.budgets || typeof data.budgets !== "object" || Array.isArray(data.budgets)
    || Object.entries(data.budgets).some(([month, amount]) => !isValidMonth(month)
      || !Number.isFinite(amount) || amount <= 0)) {
    throw new Error("The backup contains invalid monthly budgets.");
  }
  if (data.theme !== "light" && data.theme !== "dark") {
    throw new Error("The backup contains an invalid theme preference.");
  }
  return data;
}

async function restoreBackupData(backup) {
  if (!accountDataReady || !navigator.onLine) {
    showStorageMessage("Connect to your account before restoring a backup.");
    return false;
  }
  const restoredTransactions = backup.transactions.map((item) => ({
    ...item,
    id: isUuid(item.id) ? item.id : createId(),
  }));
  const restoredBudgets = { ...backup.budgets };
  const { error } = await supabaseClient.rpc("replace_account_data", {
    p_transactions: restoredTransactions,
    p_budgets: Object.entries(backup.budgets).map(([month, amount]) => ({ month, amount })),
  });
  if (error) {
    showStorageMessage("The backup could not be restored. Your existing account data was not replaced.");
    console.error("PennyWise could not restore the cloud backup:", error);
    return false;
  }

  transactions = restoredTransactions;
  budgets = restoredBudgets;
  budgetInputMonth = "";
  monthFilter.value = "all";
  searchInput.value = "";
  typeFilter.value = "all";
  categoryFilter.value = "all";
  dismissUndo();
  resetForm();
  setTheme(backup.theme, true);
  render();
  showStorageMessage("Backup restored successfully.");
  return true;
}

function initializeTheme() {
  let theme = "light";
  try {
    theme = localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch (error) {
    console.error("PennyWise could not load the saved theme:", error);
  }
  setTheme(theme, false);
}

function setTheme(theme, persist) {
  const isDark = theme === "dark";
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  themeToggle.setAttribute("aria-pressed", String(isDark));
  themeToggle.setAttribute("aria-label", `Switch to ${isDark ? "light" : "dark"} mode`);
  themeIcon.textContent = isDark ? "☀" : "☾";
  themeLabel.textContent = isDark ? "Light mode" : "Dark mode";
  document.querySelector('meta[name="theme-color"]').content = isDark ? "#141c17" : "#f5f7f4";

  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
    } catch (error) {
      showStorageMessage("The theme changed, but this browser could not save your preference.");
      console.error("PennyWise could not save the selected theme:", error);
    }
  }
}

function updateNetworkStatus() {
  const isOnline = navigator.onLine;
  networkLabel.textContent = isOnline
    ? (currentUser ? "Cloud sync active" : "Your money, in focus")
    : "Offline · reconnect to sync";
  statusDot.classList.toggle("offline", !isOnline);
  const canWrite = isOnline && accountDataReady;
  [...form.querySelectorAll("input, select, button"), ...budgetForm.querySelectorAll("input, button")]
    .forEach((control) => {
      control.disabled = !canWrite;
    });
  list.querySelectorAll('button[data-action]').forEach((button) => {
    button.disabled = !canWrite;
  });
  document.querySelector("#undo-delete").disabled = !canWrite;
}

async function updatePushButton() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    pushToggle.disabled = true;
    pushToggle.textContent = "Notifications unavailable";
    return;
  }
  if (typeof config.vapidPublicKey !== "string"
    || config.vapidPublicKey.length < 80
    || !/^[A-Za-z0-9_-]+$/.test(config.vapidPublicKey)) {
    pushToggle.disabled = true;
    pushToggle.textContent = "Notifications need setup";
    return;
  }

  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) {
      pushToggle.disabled = true;
      pushToggle.textContent = "Notifications unavailable";
      return;
    }
    const subscription = await registration.pushManager.getSubscription();
    pushToggle.disabled = false;
    pushToggle.textContent = subscription ? "Disable notifications" : "Enable notifications";
  } catch (error) {
    pushToggle.disabled = true;
    pushToggle.textContent = "Notifications unavailable";
    console.error("PennyWise could not inspect push notification status:", error);
  }
}

async function togglePushNotifications() {
  if (!currentUser || !accountDataReady || !navigator.onLine) {
    showStorageMessage("Sign in and connect to the internet to manage notifications.");
    return;
  }
  if (!("Notification" in window)) {
    showStorageMessage("This browser does not support push notifications.");
    return;
  }
  pushToggle.disabled = true;
  try {
    const isSubscribed = pushToggle.textContent === "Disable notifications";
    if (!isSubscribed) {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error(permission === "denied"
          ? "Notifications are blocked in this browser's settings."
          : "Notification permission was not granted.");
      }
    }
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) throw new Error("The app service worker is not active yet. Reload the page and try again.");
    const existing = await registration.pushManager.getSubscription();
    if (existing) {
      const { error } = await supabaseClient.from("push_subscriptions").delete()
        .eq("endpoint", existing.endpoint).eq("user_id", currentUser.id);
      if (error) throw error;
      await existing.unsubscribe();
      showStorageMessage("Push notifications are disabled on this device.");
      return;
    }

    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(config.vapidPublicKey),
    });
    const { error } = await supabaseClient.from("push_subscriptions").upsert({
      endpoint: subscription.endpoint,
      user_id: currentUser.id,
      subscription: subscription.toJSON(),
    }, { onConflict: "endpoint" });
    if (error) {
      await subscription.unsubscribe();
      throw error;
    }

    const { error: pushError } = await supabaseClient.functions.invoke("send-push", {
      body: { type: "test" },
    });
    if (pushError) {
      showStorageMessage("Your device is subscribed, but the push service is not deployed yet.");
      console.error("PennyWise could not send a test notification:", pushError);
    } else {
      showStorageMessage("Notifications are enabled. A test notification is on its way.");
    }
  } catch (error) {
    showStorageMessage(error.message || "Notifications could not be updated. Check browser permission and backend setup.");
    console.error("PennyWise push notification setup failed:", error);
  } finally {
    await updatePushButton();
  }
}

function urlBase64ToUint8Array(value) {
  const padding = "=".repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

async function installApp() {
  if (!installPrompt) return;
  try {
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") installButton.hidden = true;
    installPrompt = null;
  } catch (error) {
    showStorageMessage("The install prompt could not be opened. Use your browser menu to install PennyWise.");
    console.error("PennyWise install prompt failed:", error);
  }
}

function startEditing(transaction) {
  editingId = transaction.id;
  typeInputs.find((input) => input.value === transaction.type).checked = true;
  updateTypeStyles();
  updateCategories(transaction.type);
  amountInput.value = transaction.amount.toFixed(2);
  categoryInput.value = transaction.category;
  dateInput.value = transaction.date;
  noteInput.value = transaction.note;
  submitLabel.textContent = "Save changes";
  cancelEditButton.hidden = false;
  document.querySelector("#form-heading").textContent = "Edit transaction";
  document.querySelector("#form-eyebrow").textContent = "UPDATE ENTRY";
  document.querySelector("#form-heading").scrollIntoView({ behavior: "smooth", block: "center" });
  amountInput.focus({ preventScroll: true });
}

function resetForm() {
  editingId = null;
  form.reset();
  typeInputs.find((input) => input.value === "expense").checked = true;
  dateInput.value = getLocalDate();
  updateTypeStyles();
  updateCategories("expense");
  submitLabel.textContent = "Add transaction";
  cancelEditButton.hidden = true;
  document.querySelector("#form-heading").textContent = "Add transaction";
  document.querySelector("#form-eyebrow").textContent = "MAKE IT COUNT";
}

function updateCategories(type) {
  const currentValue = categoryInput.value;
  categoryInput.replaceChildren(...CATEGORIES[type].map((category) => new Option(category, category)));
  if (CATEGORIES[type].includes(currentValue)) categoryInput.value = currentValue;
}

function updateTypeStyles() {
  typeInputs.forEach((input) => {
    input.closest(".type-option").classList.toggle("selected", input.checked);
  });
}

function getSelectedType() {
  return typeInputs.find((input) => input.checked).value;
}

function getCategoryIcon(category, type) {
  if (type === "income") return "↗";
  const icons = {
    "Food & drink": "⌁",
    Shopping: "◇",
    Housing: "⌂",
    Transport: "↗",
    Bills: "▤",
    Health: "✚",
    Entertainment: "♫",
    Other: "·",
  };
  return icons[category] || "·";
}

function getLocalDate() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function createId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function isUuid(value) {
  return typeof value === "string"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function showStorageMessage(message) {
  storageMessage.textContent = message;
  storageMessage.hidden = false;
}

if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(new URL("./sw.js", window.location.href))
      .catch((error) => {
        console.error("PennyWise could not register offline support:", error);
      });
  });
}
