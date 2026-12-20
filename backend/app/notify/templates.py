from app.core.enums import ServiceCode, TemplateKey as T

TEMPLATES: dict[T, str] = {
    T.ack: "आपका अनुरोध मिल गया ({ref})। अभी बुकिंग पक्की नहीं है, हमारी टीम जल्द पुष्टि करेगी।",
    T.missed_call: "आपकी कॉल मिली। हम जल्द ही आपको वापस कॉल करेंगे। या अपनी ज़रूरत का वॉइस नोट भेजें।",
    T.clarify: "आपके अनुरोध ({ref}) के लिए कृपया बताएं: {question}",
    T.confirmed: "बुकिंग पक्की ({ref}): {service}, {date}, {time_window}। ऑपरेटर: {operator}। अनुमानित खर्च: ₹{amount}। रद्द करने के लिए 1 भेजें। बुकिंग देखें: {link}",
    T.waitlisted: "आपका अनुरोध ({ref}) कतार में है। मशीन खाली होते ही हम आपको सूचित करेंगे।",
    T.queue_position: "आप कतार में {position}वें स्थान पर हैं ({ref})।",
    T.operator_on_way: "ऑपरेटर {operator} रास्ते में हैं ({ref})। फ़ोन: {phone}",
    T.completed_bill: "काम पूरा हुआ ({ref})। बिल देखें और UPI से भुगतान करें, या नकद ऑपरेटर को दें: {link}",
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
    T.onboard_details: "नमस्ते! धरती एग्री रेंटल्स में आपका स्वागत है। पहली बार के लिए एक ही संदेश (लिखकर या वॉइस नोट) में बताएं: 1) कौन सी मशीन/औज़ार किराये पर चाहिए, 2) आपकी जगह (गाँव), 3) कौन सा खेत, 4) आपका नाम।",
    T.staff_message: "{text}",
    T.ask_missing: "आपका अनुरोध ({ref}) मिल गया। आगे बढ़ने के लिए कृपया एक संदेश में बताएं: {items}",
    T.slot_options: "{date} को मशीन खाली नहीं है ({ref})। ये समय खाली हैं, सिर्फ़ नंबर भेजें:\n{options}\n0 - हमें कॉल करें",
    T.invalid_choice: "कृपया सूची में से सिर्फ़ नंबर भेजें:\n{options}",
    T.feedback_request: "धन्यवाद! हमारी सेवा ({ref}) कैसी रही? 1 से 5 के बीच एक नंबर भेजकर रेटिंग दें (5 सबसे अच्छा), और संदेश या वॉइस नोट में बताएं कि काम कैसा रहा और हम क्या सुधार सकते हैं।",
    T.feedback_thanks: "आपकी राय के लिए धन्यवाद।",
    T.cash_noted: "ठीक है, ₹{amount} नकद ऑपरेटर को दें। रसीद आपको WhatsApp पर मिलेगी।",
}

SERVICE_HI: dict[ServiceCode, str] = {
    ServiceCode.rotavator: "ट्रैक्टर + रोटावेटर",
    ServiceCode.seed_drill: "सीड ड्रिल",
    ServiceCode.combine: "कंबाइन हार्वेस्टर",
    ServiceCode.straw_reaper: "स्ट्रॉ रीपर",
    ServiceCode.small_tool: "छोटे औज़ार",
}


TEMPLATES_EN: dict[T, str] = {
    T.ack: "We received your request ({ref}). It is not confirmed yet, our team will confirm soon.",
    T.missed_call: "We got your call. We will call you back soon. Or send a voice note with what you need.",
    T.clarify: "For your request ({ref}) please tell us: {question}",
    T.confirmed: "Booking confirmed ({ref}): {service}, {date}, {time_window}. Operator: {operator}. Estimated cost: Rs {amount}. Send 1 to cancel. View booking: {link}",
    T.waitlisted: "Your request ({ref}) is in the queue. We will tell you as soon as a machine is free.",
    T.queue_position: "You are number {position} in the queue ({ref}).",
    T.operator_on_way: "Operator {operator} is on the way ({ref}). Phone: {phone}",
    T.completed_bill: "Work done ({ref}). See the bill and pay by UPI, or give cash to the operator: {link}",
    T.rescheduled: "New time for your booking ({ref}): {date}, {time_window}.",
    T.cancelled: "Your booking ({ref}) is cancelled. Reason: {reason}",
    T.otp: "Code to confirm the work: {otp} ({ref}). Tell this code to the operator only when the work is done.",
    T.payment_received: "Received Rs {amount}, thank you. Balance: Rs {balance}.",
    T.due_reminder: "Hello {name}, your balance is Rs {balance}. Please pay. Bill: {link}",
    T.delay_notice: "Sorry, a machine breakdown will delay your booking ({ref}). We will share a new time soon.",
    T.straw_reaper_offer: "Do not burn stubble after harvest. A straw reaper is available on {date} ({ref}). Send 1 to book.",
    T.tool_due_reminder: "{tool} is due back on {date}. Please return it on time.",
    T.tool_overdue: "{tool} is {days} days late. Please return it soon.",
    T.weather_hold: "Your booking ({ref}) is on hold due to bad weather. Proposed new time: {new_date}, {time_window}. Tell us if this is OK.",
    T.owner_snapshot: "Your report ({view}) is ready: {link}",
    T.onboard_details: "Hello! Welcome to Dharti Agri Rentals. As this is your first time, please send ONE message (text or voice note) with: 1) the tool or machine you want to rent, 2) your location (village), 3) which field, 4) your name.",
    T.staff_message: "{text}",
    T.ask_missing: "We got your request ({ref}). To go ahead, please tell us in one message: {items}",
    T.slot_options: "No machine is free on {date} ({ref}). These times are free, send only the number:\n{options}\n0 - Call us",
    T.invalid_choice: "Please send only a number from the list:\n{options}",
    T.feedback_request: "Thank you! How was our service ({ref})? Send a number from 1 to 5 to rate us (5 is best), and tell us in a message or voice note how the work was and what we should improve.",
    T.feedback_thanks: "Thank you for your feedback.",
    T.cash_noted: "OK, give Rs {amount} in cash to the operator. You will get the receipt on WhatsApp.",
}
SERVICE_EN: dict[str, str] = {ServiceCode.rotavator: "Tractor + Rotavator", ServiceCode.seed_drill: "Seed Drill",
                              ServiceCode.combine: "Combine Harvester", ServiceCode.straw_reaper: "Straw Reaper",
                              ServiceCode.small_tool: "Small tools"}


def params_of(key: T) -> list[str]:
    import string
    return [f for _, f, _, _ in string.Formatter().parse(TEMPLATES[key]) if f]


def render(key: T, params: dict, lang: str = "hi") -> str:
    if lang == "en":
        hi_to_en = {SERVICE_HI[c]: SERVICE_EN[c] for c in SERVICE_HI}
        params = {k: hi_to_en.get(v, v) for k, v in params.items()}
    return (TEMPLATES_EN if lang == "en" else TEMPLATES)[key].format(**{p: params.get(p, "") for p in params_of(key)})


def inr(paise: int) -> str:
    r = str(round(paise / 100))
    if len(r) <= 3:
        return r
    head, tail = r[:-3], r[-3:]
    groups = []
    while len(head) > 2:
        groups.insert(0, head[-2:])
        head = head[:-2]
    return ",".join(([head] if head else []) + groups) + "," + tail


MISSING_ASK = {
    "hi": {"service_code": "कौन सी मशीन चाहिए (रोटावेटर, सीड ड्रिल, कंबाइन, स्ट्रॉ रीपर)", "village_id": "हमारे सेवा क्षेत्र में आपके खेत का सही गाँव",
           "acres": "खेत कितना बड़ा है (बीघा या एकड़)", "preferred_from": "मशीन किस दिन चाहिए"},
    "en": {"service_code": "which machine you need (rotavator, seed drill, combine, straw reaper)", "village_id": "the exact village of your field within our service area",
           "acres": "how big the field is (bigha or acres)", "preferred_from": "which day you need it"},
}

QUESTIONS: dict[str, str] = {
    "area_value": "आपके खेत का रकबा कितना है? (बीघा या एकड़ में बताएं)",
    "area_unit": "रकबा बीघा में है या एकड़ में?",
    "village": "आपका गाँव कौन सा है?",
    "service_code": "आपको कौन सी मशीन चाहिए? (सीड ड्रिल, रोटावेटर, कंबाइन या स्ट्रॉ रीपर)",
    "preferred_from": "आपको मशीन किस तारीख को चाहिए?",
    "crop": "आप कौन सी फसल लगा रहे हैं?",
}
