module.exports = async function sendCode(email, code) {
    const apiKey = process.env.SL_API_KEY;
    const from = process.env.SL_FROM;

    if (!apiKey || !from) {
        throw new Error("Sendliberty credentials are not configured");
    }

    const response = await fetch("https://sendliberty.com/api/send", {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${apiKey}`,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            from: `RevOx <${from}>`,
            to: email,
            subject: "Код подтверждения RevOx",
            text: `Твой код подтверждения RevOx: ${code}\n\nЕсли ты не регистрировался в RevOx, просто проигнорируй это письмо.`,
            html: `
                <div style="font-family:Arial,sans-serif">
                    <h2>RevOx</h2>
                    <p>Твой код подтверждения:</p>
                    <h1 style="letter-spacing:6px">${code}</h1>
                    <p>Если ты не регистрировался в RevOx, проигнорируй это письмо.</p>
                </div>
            `
        })
    });

    const raw = await response.text();
    let result;

    try {
        result = JSON.parse(raw);
    } catch {
        result = null;
    }

    if (!response.ok) {
        console.error("Sendliberty error:", response.status, raw);
        throw new Error(`Sendliberty request failed (${response.status})`);
    }

    console.log("Verification email accepted by Sendliberty");
    return result;
};
