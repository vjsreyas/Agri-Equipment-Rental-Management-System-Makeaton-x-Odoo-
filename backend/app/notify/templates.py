"""Fixed Hindi templates. The only text ever sent to farmers. Params are filled by the backend, never by the LLM."""
from app.core.enums import ServiceCode, TemplateKey as T

TEMPLATES: dict[T, str] = {
    T.ack: "आपका अनुरोध मिल गया ({ref})। अभी बुकिंग पक्की नहीं है, हमारी टीम जल्द पुष्टि करेगी।",
    T.missed_call: "आपकी कॉल मिली। हम जल्द ही आपको वापस कॉल करेंगे। या अपनी ज़रूरत का वॉइस नोट भेजें।",
    T.clarify: "आपके अनुरोध ({ref}) के लिए कृपया बताएं: {question}",
    T.confirmed: "बुकिंग पक्की ({ref}): {service}, {date}, {time_window}। ऑपरेटर: {operator}। अनुमानित खर्च: ₹{amount}। रद्द करने के लिए 1 भेजें।",
    T.waitlisted: "आपका अनुरोध ({ref}) कतार में है। मशीन खाली होते ही हम आपको सूचित करेंगे।",
    T.queue_position: "आप कतार में {position}वें स्थान पर हैं ({ref})।",
    T.operator_on_way: "ऑपरेटर {operator} रास्ते में हैं ({ref})। फ़ोन: {phone}",
    T.completed_bill: "काम पूरा हुआ ({ref})। आपका बिल: {link}",
    T.rescheduled: "आपकी बुकिंग ({ref}) का नया समय: {date}, {time_window}।",
    T.cancelled: "आपकी बुकिंग ({ref}) रद्द कर दी गई है। कारण: {reason}",
    T.otp: "काम की पुष्टि के लिए कोड: {otp} ({ref})। काम पूरा होने पर ही यह कोड ऑपरेटर को बताएं।",
    T.payment_received: "₹{amount} प्राप्त हुए, धन्यवाद। बाकी राशि: ₹{balance}।",
    T.due_reminder: "नमस्ते {name} जी, आपका बकाया ₹{balance} है। कृपया भुगतान करें। बिल: {link}",
    T.delay_notice: "माफ़ कीजिए, मशीन खराब होने से आपकी बुकिंग ({ref}) में देरी होगी। हम जल्द नया समय बताएंगे।",
    T.straw_reaper_offer: ("कटाई के बाद पराली न जलाएं। जलाने पर एक साल तक किसान सम्मान निधि और MSP पर बिक्री बंद हो सकती है। "
                           "स्ट्रॉ रीपर {date} को उपलब्ध है ({ref})। बुक करने के लिए 1 भेजें।"),
    T.tool_due_reminder: "{tool} लौटाने की तारीख {date} है। कृपया समय पर लौटाएं।",
    T.tool_overdue: "{tool} लौटाने में {days} दिन की देरी हो गई है। कृपया जल्द लौटाएं।",
    T.weather_hold: "खराब मौसम के कारण आपकी बुकिंग ({ref}) रोकी गई है। प्रस्तावित नया समय: {new_date}, {time_window}। मंज़ूर हो तो हमें बताएं।",
    T.owner_snapshot: "आपकी रिपोर्ट ({view}) तैयार है: {link}",
}

SERVICE_HI: dict[ServiceCode, str] = {
    ServiceCode.rotavator: "ट्रैक्टर + रोटावेटर",
    ServiceCode.seed_drill: "सीड ड्रिल",
    ServiceCode.combine: "कंबाइन हार्वेस्टर",
    ServiceCode.straw_reaper: "स्ट्रॉ रीपर",
    ServiceCode.small_tool: "छोटे औज़ार",
}


def params_of(key: T) -> list[str]:
    import string
    return [f for _, f, _, _ in string.Formatter().parse(TEMPLATES[key]) if f]


def render(key: T, params: dict) -> str:
    return TEMPLATES[key].format(**{p: params.get(p, "") for p in params_of(key)})


def inr(paise: int) -> str:
    """Indian grouping: 120000000 paise -> '12,00,000'."""
    r = str(round(paise / 100))
    if len(r) <= 3:
        return r
    head, tail = r[:-3], r[-3:]
    groups = []
    while len(head) > 2:
        groups.insert(0, head[-2:])
        head = head[:-2]
    return ",".join(([head] if head else []) + groups) + "," + tail


# Fixed clarification questions for POST /requests/{id}/ask-farmer (the {question} param of the `clarify` template).
QUESTIONS: dict[str, str] = {
    "area_value": "आपके खेत का रकबा कितना है? (बीघा या एकड़ में बताएं)",
    "area_unit": "रकबा बीघा में है या एकड़ में?",
    "village": "आपका गाँव कौन सा है?",
    "service_code": "आपको कौन सी मशीन चाहिए? (सीड ड्रिल, रोटावेटर, कंबाइन या स्ट्रॉ रीपर)",
    "preferred_from": "आपको मशीन किस तारीख को चाहिए?",
    "crop": "आप कौन सी फसल लगा रहे हैं?",
}
