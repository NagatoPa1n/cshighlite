package gg.cshighlite.telegram;

/** Bot messages in Uzbek (default), Russian and English. */
final class Texts {

    final String cmdStart, cmdHelp, description, shortDescription, welcome, help, helpNotLinked, openApp,
            makeAnother, watch, cmdAlerts, alertsOn, alertsOff, makeVideo,
            openOnSite, queued, recording, encoding, sending, tryAgain;
    private final String linked, welcomeBack, videoReady, videoReadyLink, gotAce, gotAceMap, gotMoment, gotMomentMap, moment, more,
            queuedAt, renderFailed;

    private Texts(String[] s) {
        cmdStart = s[0]; cmdHelp = s[1]; description = s[2]; shortDescription = s[3]; welcome = s[4];
        help = s[5]; helpNotLinked = s[6]; openApp = s[7]; makeAnother = s[8]; watch = s[9];
        linked = s[10]; welcomeBack = s[11]; videoReady = s[12]; videoReadyLink = s[13];
        cmdAlerts = s[14]; alertsOn = s[15]; alertsOff = s[16]; makeVideo = s[17];
        gotAce = s[18]; gotAceMap = s[19]; gotMoment = s[20]; gotMomentMap = s[21]; moment = s[22]; more = s[23];
        openOnSite = s[24]; queued = s[25]; queuedAt = s[26]; recording = s[27]; encoding = s[28]; sending = s[29];
        renderFailed = s[30]; tryAgain = s[31];
    }

    String linked(String nickname) { return linked.replace("{nick}", nickname); }
    String welcomeBack(String nickname) { return welcomeBack.replace("{nick}", nickname); }
    String videoReady(String title) { return videoReady.replace("{title}", title); }
    String videoReadyLink(String title) { return videoReadyLink.replace("{title}", title); }
    /** map: "Mirage", or empty when it isn't known. */
    String gotAce(String map) { return map.isEmpty() ? gotAce : gotAceMap.replace("{map}", map); }
    String gotMoment(String label, String map) { return (map.isEmpty() ? gotMoment : gotMomentMap.replace("{map}", map)).replace("{label}", label); }
    String moment(int round, String label) { return moment.replace("{round}", String.valueOf(round)).replace("{label}", label); }
    String queuedAt(int place) { return queuedAt.replace("{n}", String.valueOf(place)); }
    String renderFailed(String name) { return renderFailed.replace("{name}", name); }
    String more(int count) { return more.replace("{n}", String.valueOf(count)); }

    /** uz, ru or en from Telegram's language_code (Uzbek when unknown). */
    static String lang(String code) {
        if (code == null) return "uz";
        String c = code.toLowerCase();
        if (c.startsWith("ru") || c.startsWith("kk") || c.startsWith("ky") || c.startsWith("tg") || c.startsWith("be") || c.startsWith("uk")) return "ru";
        if (c.startsWith("en")) return "en";
        return "uz";
    }

    static Texts of(String lang) {
        return switch (lang == null ? "uz" : lang) {
            case "ru" -> RU;
            case "en" -> EN;
            default -> UZ;
        };
    }

    private static final Texts UZ = new Texts(new String[]{
            "Boshlash",
            "Yordam",
            "CSHighlite: FACEIT demolaringizdan CS2 highlight va Highlite Reel videolar.\n\n"
                    + "Pastdagi «CSHighlite» tugmasini bosing, FACEIT bilan kiring, lahzalarni tanlang. Tayyor video shu chatga keladi.",
            "FACEIT demodan CS2 highlight videolar. Tayyor video shu chatga keladi.",
            "Salom! 👋 Bu CSHighlite boti.\n\n"
                    + "🎬 FACEIT matchlaringizdan CS2 highlight videolar yasaymiz.\n"
                    + "1. Pastdagi tugmani bosing va FACEIT bilan kiring\n"
                    + "2. Demo yuklang yoki matchni oching, lahzalarni tanlang\n"
                    + "3. Tayyor video shu chatga keladi 📩",
            "Ilovani ochish uchun pastdagi tugmani bosing. Yasagan videolaringiz shu chatga keladi 📩",
            "Ilovani oching va FACEIT bilan kiring: shunda videolaringiz shu chatga keladi 📩",
            "🎬 CSHighlite'ni ochish",
            "🎬 Yana video yasash",
            "▶️ Videoni ko'rish",
            "✅ Ulandi! Salom, {nick}.\nEndi yasagan har bir videongiz shu chatga keladi 📩",
            "Qaytganingiz bilan, {nick}! 👋 Videolaringiz shu chatga keladi 📩",
            "🔥 {title}\n\nVideongiz tayyor! Do'stlaringizga yuboring yoki Instagram'ga joylang.\n\ncshighlite.uz",
            "🔥 {title}\n\nVideongiz tayyor! Ko'rish va yuklab olish uchun tugmani bosing.",
            "Eng zo'r lahzalar xabari: yoqish / o'chirish",
            "🔔 Yoqildi. O'yiningiz tayyor bo'lganda eng zo'r lahzalaringizni shu yerga yozaman.",
            "🔕 O'chirildi. Lahzalar haqida yozmayman, tayyor videolar esa kelaveradi. Qayta yoqish: /alerts",
            "🎬 Video yasash",
            "🔥 ACE qildingiz!",
            "🔥 ACE qildingiz! ({map})",
            "⚡ Zo'r lahza: {label}",
            "⚡ Zo'r lahza: {label} ({map})",
            "{round}-raund: {label}",
            "va yana {n} ta lahza",
            "Saytda ochish",
            "Navbatda",
            "Navbatda: {n}-o'rin",
            "Lahzalar yozib olinmoqda",
            "Video yig'ilmoqda",
            "Video yuborilmoqda",
            "⚠️ {name}\n\nBu video chiqmadi. Kechirasiz! Tugmani bosib, qayta urinib ko'ring.",
            "🔁 Qayta urinish",
    });

    private static final Texts RU = new Texts(new String[]{
            "Начать",
            "Помощь",
            "CSHighlite: хайлайты CS2 и Highlite Reel из ваших демок FACEIT.\n\n"
                    + "Нажмите кнопку «CSHighlite» внизу, войдите через FACEIT, выберите моменты. Готовое видео придёт в этот чат.",
            "Хайлайты CS2 из демок FACEIT. Готовое видео придёт в этот чат.",
            "Привет! 👋 Это бот CSHighlite.\n\n"
                    + "🎬 Делаем хайлайты CS2 из ваших матчей FACEIT.\n"
                    + "1. Нажмите кнопку внизу и войдите через FACEIT\n"
                    + "2. Загрузите демку или откройте матч, выберите моменты\n"
                    + "3. Готовое видео придёт в этот чат 📩",
            "Нажмите кнопку внизу, чтобы открыть приложение. Ваши видео приходят в этот чат 📩",
            "Откройте приложение и войдите через FACEIT: тогда видео будут приходить в этот чат 📩",
            "🎬 Открыть CSHighlite",
            "🎬 Сделать ещё видео",
            "▶️ Смотреть видео",
            "✅ Подключено! Привет, {nick}.\nТеперь каждое ваше видео будет приходить в этот чат 📩",
            "С возвращением, {nick}! 👋 Ваши видео приходят в этот чат 📩",
            "🔥 {title}\n\nВаше видео готово! Отправьте друзьям или выложите в Instagram.\n\ncshighlite.uz",
            "🔥 {title}\n\nВаше видео готово! Нажмите кнопку, чтобы посмотреть и скачать.",
            "Сообщения о лучших моментах: вкл / выкл",
            "🔔 Включено. Когда матч будет готов, напишу сюда о ваших лучших моментах.",
            "🔕 Выключено. О моментах писать не буду, а готовые видео будут приходить. Включить снова: /alerts",
            "🎬 Сделать видео",
            "🔥 Вы сделали ACE!",
            "🔥 Вы сделали ACE! ({map})",
            "⚡ Отличный момент: {label}",
            "⚡ Отличный момент: {label} ({map})",
            "Раунд {round}: {label}",
            "и ещё моментов: {n}",
            "Открыть на сайте",
            "В очереди",
            "В очереди: {n}-е место",
            "Записываем моменты",
            "Собираем видео",
            "Отправляем видео",
            "⚠️ {name}\n\nЭто видео не получилось. Извините! Нажмите кнопку, чтобы попробовать ещё раз.",
            "🔁 Попробовать ещё раз",
    });

    private static final Texts EN = new Texts(new String[]{
            "Start",
            "Help",
            "CSHighlite: CS2 highlights and Highlite Reels from your FACEIT demos.\n\n"
                    + "Tap the «CSHighlite» button below, sign in with FACEIT, pick your moments. The finished video comes to this chat.",
            "CS2 highlights from FACEIT demos. Finished videos come to this chat.",
            "Hi! 👋 This is the CSHighlite bot.\n\n"
                    + "🎬 We make CS2 highlight videos from your FACEIT matches.\n"
                    + "1. Tap the button below and sign in with FACEIT\n"
                    + "2. Upload a demo or open a match, pick your moments\n"
                    + "3. The finished video comes to this chat 📩",
            "Tap the button below to open the app. Your videos come to this chat 📩",
            "Open the app and sign in with FACEIT: then your videos come to this chat 📩",
            "🎬 Open CSHighlite",
            "🎬 Make another video",
            "▶️ Watch the video",
            "✅ Connected! Hi, {nick}.\nEvery video you make now comes to this chat 📩",
            "Welcome back, {nick}! 👋 Your videos come to this chat 📩",
            "🔥 {title}\n\nYour video is ready! Send it to friends or post it on Instagram.\n\ncshighlite.uz",
            "🔥 {title}\n\nYour video is ready! Tap the button to watch and download it.",
            "Best moment messages: on / off",
            "🔔 On. When your match is ready, I'll tell you about your best moments here.",
            "🔕 Off. No messages about moments; finished videos still come. Turn on again: /alerts",
            "🎬 Make a video",
            "🔥 You got an ACE!",
            "🔥 You got an ACE! ({map})",
            "⚡ Great moment: {label}",
            "⚡ Great moment: {label} ({map})",
            "Round {round}: {label}",
            "and {n} more",
            "Open on the site",
            "In the queue",
            "In the queue: number {n}",
            "Recording the moments",
            "Putting the video together",
            "Sending the video",
            "⚠️ {name}\n\nThis video didn't work. Sorry! Tap the button to try again.",
            "🔁 Try again",
    });
}
