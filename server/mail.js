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
            subject: "Подтверждение адреса электронной почты — RevOx",
            text: [
                "Здравствуйте!",
                "",
                "Для подтверждения адреса электронной почты в RevOx используйте следующий код:",
                "",
                code,
                "",
                "Срок действия кода — 5 минут.",
                "",
                "Если Вы не запрашивали регистрацию или подтверждение адреса, проигнорируйте это письмо.",
                "",
                "С уважением,",
                "Команда RevOx",
                "Автоматическое уведомление — отвечать на это письмо не требуется."
            ].join("\\n"),
            html: `
                <div style="margin:0;padding:36px 16px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#202124">
                  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;overflow:hidden">
                    <div style="padding:25px 30px;background:#17151f">
                      <div style="font-size:23px;font-weight:700;letter-spacing:1px;color:#ffffff">RevOx</div>
                      <div style="margin-top:6px;font-size:12px;color:#b8b3c7">Система подтверждения аккаунта</div>
                    </div>
                    <div style="padding:30px">
                      <h2 style="margin:0 0 16px;font-size:21px;font-weight:600;color:#202124">Подтверждение электронной почты</h2>
                      <p style="margin:0 0 18px;font-size:14px;line-height:1.65;color:#4b5563">Здравствуйте! Для подтверждения адреса электронной почты в RevOx введите указанный ниже код.</p>
                      <div style="padding:20px;text-align:center;background:#f6f4fb;border:1px solid #e8e2f5;border-radius:10px">
                        <div style="font-size:11px;letter-spacing:1.5px;color:#777184;text-transform:uppercase">Код подтверждения</div>
                        <div style="margin-top:10px;font-size:32px;font-weight:700;letter-spacing:8px;color:#7045b8">${code}</div>
                      </div>
                      <p style="margin:18px 0 0;font-size:13px;line-height:1.6;color:#6b7280">Срок действия кода — <strong>5 минут</strong>. Не передавайте его третьим лицам.</p>
                      <div style="height:1px;margin:24px 0;background:#e5e7eb"></div>
                      <p style="margin:0;font-size:13px;line-height:1.6;color:#6b7280">Если Вы не запрашивали регистрацию или подтверждение адреса, проигнорируйте это письмо. Дополнительных действий не требуется.</p>
                    </div>
                    <div style="padding:18px 30px;background:#f9fafb;border-top:1px solid #e5e7eb">
                      <div style="font-size:12px;color:#6b7280">С уважением, команда RevOx</div>
                      <div style="margin-top:5px;font-size:11px;color:#9ca3af">Автоматическое уведомление. Пожалуйста, не отвечайте на это письмо.</div>
                    </div>
                  </div>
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
