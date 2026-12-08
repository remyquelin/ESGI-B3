const form = document.querySelector("#login-form");
const error = document.querySelector("#login-error");
const plans = new Set(["essential", "comfort", "performance"]);
const loginParams = new URLSearchParams(location.search);
const requestedPlan = loginParams.get("plan");
const consoleUrl = new URL("console.html", location.href);
if (plans.has(requestedPlan)) consoleUrl.searchParams.set("plan", requestedPlan);

const requestedReturn = loginParams.get("return_to");
if (requestedReturn) {
  const destination = new URL(requestedReturn, location.href);
  const legacyConsolePath = new URL("console", location.href).pathname;
  if (
    destination.origin === location.origin
    && [consoleUrl.pathname, legacyConsolePath].includes(destination.pathname)
  ) {
    consoleUrl.pathname = destination.pathname;
    consoleUrl.search = destination.search;
    consoleUrl.hash = destination.hash;
  }
}
const returnTo = consoleUrl.href;

async function submitLogin(email, password) {
  const response = await fetch("/auth/password", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  if (!response.ok) throw new Error(response.status === 401 ? "Adresse e-mail ou mot de passe invalide." : "Connexion indisponible. Réessayez plus tard.");
  window.location.assign(returnTo);
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  error.textContent = "";
  const data = new FormData(form);
  try {
    await submitLogin(String(data.get("email")), String(data.get("password")));
  } catch (reason) {
    error.textContent = reason.message;
  }
});

document.querySelector("#sso-button").addEventListener("click", () => {
  const returnPath = `${consoleUrl.pathname}${consoleUrl.search}${consoleUrl.hash}`;
  window.location.assign(`/auth/oidc/start?return_to=${encodeURIComponent(returnPath)}`);
});
