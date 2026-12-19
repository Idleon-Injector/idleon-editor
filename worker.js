// The site is files, except for the Apple login's two calls: the game's Apple services don't let other sites read
// their answers, so the player's browser asks here and this asks the game. It stores nothing, writes no logs, and only
// ever calls these two fixed addresses. For a moment it sees the finished Apple login, as any relay would.
const CALLS = { "/apple/code": "tspa", "/apple/status": "capsc" };

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const call = CALLS[url.pathname];
        if (!call) return env.ASSETS.fetch(request);
        // Only this site's own pages, so it isn't a free relay for anyone else.
        if (request.method !== "POST" || request.headers.get("origin") !== url.origin) return new Response(null, { status: 403 });
        const body = call === "capsc" ? await request.text() : undefined;
        if (body && body.length > 1000) return new Response(null, { status: 413 });
        let answer;
        try {
            answer = await fetch(`https://us-central1-idlemmo.cloudfunctions.net/${call}`, {
                method: "POST",
                headers: { "content-type": "application/x-www-form-urlencoded" },
                body,
            });
        } catch {
            return new Response(null, { status: 502 });
        }
        return new Response(answer.body, {
            status: answer.status,
            headers: { "content-type": "application/json", "cache-control": "no-store" },
        });
    },
};
