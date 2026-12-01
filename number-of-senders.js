const statsStorageKey = "__x7f3a91c2b6e4d8a__";
const statsSessionKey = `${statsStorageKey}-fetched`;
let statsFetchAttempted = false;
let latestStats = null;
let landingStatsInterval = null;
let landingStatsTimeout = null;

function getStatsLabel(key) {
    const translatedLabel = window.translateInterface?.(key);
    if (typeof translatedLabel === "string" && translatedLabel !== key) {
        return translatedLabel;
    }

    const englishLabels = {
        visitorCountSingular: "visitor",
        visitorCountPlural: "visitors",
        anonymousMessageCountSingular: "anonymous message",
        anonymousMessageCountPlural: "anonymous messages",
        anonymousMessageToWahyunaSingular: "anonymous message to Wahyuna",
        anonymousMessageToWahyunaPlural: "anonymous messages to Wahyuna"
    };
    return englishLabels[key] ?? key;
}

function formatCount(number) {
    if (number >= 1000000) {
        return `${(number / 1000000).toFixed(1)}M`;
    } else if (number >= 10000) {
        return `${Math.round(number / 1000)}K`;
    } else if (number >= 1000) {
        return `${(number / 1000).toFixed(1)}K`;
    }

    return number.toString();
}

function renderLandingStats(stats) {
    const statElement = document.getElementById("profileLandingStat");
    if (!statElement) return;

    const getMessage = (key, count, fallback) => {
        const template = window.translateInterface?.(key);
        const label = typeof template === "string" && template !== key
            ? template
            : fallback;
        return label.replace("{count}", formatCount(count));
    };
    const messages = [
        getMessage("landingVisitStat", stats.visitors, "This website has been visited {count} times"),
        getMessage("landingMessageStat", stats.totalMessages, "Wahyuna has received {count} anonymous messages")
    ];

    window.clearInterval(landingStatsInterval);
    window.clearTimeout(landingStatsTimeout);
    landingStatsInterval = null;
    landingStatsTimeout = null;
    statElement.classList.remove("is-changing");

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        statElement.textContent = messages.join(" · ");
        return;
    }

    let activeMessage = 0;
    statElement.textContent = messages[activeMessage];
    landingStatsInterval = window.setInterval(() => {
        statElement.classList.add("is-changing");
        landingStatsTimeout = window.setTimeout(() => {
            activeMessage = (activeMessage + 1) % messages.length;
            statElement.textContent = messages[activeMessage];
            statElement.classList.remove("is-changing");
        }, 220);
    }, 3800);
}

function renderStats(stats) {
    latestStats = stats;
    renderLandingStats(stats);
    const visitorsElement = document.getElementById("visitors");
    const messagesElement = document.getElementById("anonymous-messages");

    if (visitorsElement) {
        const visitorLabel = getStatsLabel(
            stats.visitors === 1 ? "visitorCountSingular" : "visitorCountPlural"
        );
        visitorsElement.textContent = `${formatCount(stats.visitors)} ${visitorLabel}`;
    }

    if (!messagesElement) return;
    const messageLabel = getStatsLabel(
        stats.totalMessages === 1
            ? "anonymousMessageCountSingular"
            : "anonymousMessageCountPlural"
    );

    messagesElement.textContent = `${formatCount(stats.totalMessages)} ${messageLabel}`;
}

window.addEventListener("interface-language-change", () => {
    if (latestStats) renderStats(latestStats);
});

async function getCachedStats() {
    const savedStats = await encryptedStorage.getItem(statsStorageKey);
    if (savedStats === null) return null;

    const stats = JSON.parse(savedStats);
    if (
        typeof stats?.visitors !== "number" ||
        !Number.isFinite(stats.visitors) ||
        stats.visitors < 0 ||
        typeof stats.totalMessages !== "number" ||
        !Number.isFinite(stats.totalMessages) ||
        stats.totalMessages < 0
    ) {
        throw new Error("invalid");
    }

    return stats;
}

async function incrementAnonymousMessages() {
    const stats = await getCachedStats();
    if (!stats) return;

    stats.totalMessages += 1;
    renderStats(stats);
    await encryptedStorage.setItem(statsStorageKey, JSON.stringify(stats));
}

async function nos(forceRefresh = false) {
    const cachedStats = await getCachedStats();
    if (cachedStats) renderStats(cachedStats);

    let fetchedThisSession = false;
    try {
        fetchedThisSession = sessionStorage.getItem(statsSessionKey) === "true";
    } catch (error) {
        console.error(error);
    }

    if ((!forceRefresh && (fetchedThisSession || statsFetchAttempted)) || !navigator.onLine) {
        return;
    }

    statsFetchAttempted = true;
    try {
        sessionStorage.setItem(statsSessionKey, "true");
    } catch (error) {
        console.error(error);
    }

    try {
        const response = await fetch(
            "https://wahyunaserver.wahyunadragon.workers.dev/number-of-senders",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                }
            }
        );
        const result = await response.json();

        if (
            response.ok &&
            result.success === true &&
            typeof result.visitors === "number" &&
            Number.isFinite(result.visitors) &&
            result.visitors >= 0 &&
            typeof result.totalMessages === "number" &&
            Number.isFinite(result.totalMessages) &&
            result.totalMessages >= 0
        ) {
            const latestCachedStats = await getCachedStats();
            const stats = {
                visitors: result.visitors,
                totalMessages: Math.max(
                    result.totalMessages,
                    latestCachedStats?.totalMessages ?? 0
                )
            };

            renderStats(stats);

            await encryptedStorage.setItem(statsStorageKey, JSON.stringify(stats));

            if (
                !forceRefresh &&
                !document.body.classList.contains("search-landing-page")
            ) {
                setTimeout(() => {
                    const messageLabel = getStatsLabel(
                        stats.totalMessages === 1
                            ? "anonymousMessageToWahyunaSingular"
                            : "anonymousMessageToWahyunaPlural"
                    );
                    sender(`${formatCount(stats.totalMessages)} ${messageLabel}`);
                }, 1500);
            }
            return;
        }

    } catch (error) {
        console.error(error);
    }
}

window.refreshProfileStats = () => nos(true).catch(error => {
    console.error(error);
});

nos().catch(error => {
    console.error(error);
});
