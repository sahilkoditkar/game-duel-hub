// Runs before first paint work so a saved theme does not flash.
try {
    const saved = JSON.parse(localStorage.getItem('hub.theme'));
    if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
} catch { /* storage blocked: follow the system */ }
