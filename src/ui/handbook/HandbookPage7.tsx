import { ExternalLink, Landmark, ScrollText } from 'lucide-react';
import { t } from '../../i18n/index.ts';

interface HeritageFact {
  id: string;
  englishTitle: string;
  tamilTitle: string;
  body: string;
  tamil: string;
  source: {
    label: string;
    url: string;
  };
}

/**
 * Sourced facts about Tamil language and cultural heritage.
 * Keep claims conservative and tied to the listed references; add new facts
 * only together with a verifiable citation.
 */
export const TAMIL_HERITAGE_FACTS: readonly HeritageFact[] = [
  {
    id: 'tamil-language',
    englishTitle: 'Tamil: a living classical language',
    tamilTitle: 'வாழும் செம்மொழி',
    body: 'Tamil is a Dravidian language with a literary tradition of more than two thousand years. It is an official language of the Indian state of Tamil Nadu and the union territory of Puducherry, and is also an official language of Sri Lanka and Singapore.',
    tamil:
      'தமிழ் இரண்டாயிரம் ஆண்டுகளுக்கும் மேலான இலக்கிய மரபைக் கொண்ட திராவிட மொழி. தமிழ்நாடு மற்றும் புதுச்சேரியிலும், இலங்கை மற்றும் சிங்கப்பூரிலும் இது அரசு மொழியாக உள்ளது.',
    source: {
      label: 'Encyclopaedia Britannica - Tamil language',
      url: 'https://www.britannica.com/topic/Tamil-language',
    },
  },
  {
    id: 'sangam-literature',
    englishTitle: 'Sangam literature',
    tamilTitle: 'சங்க இலக்கியம்',
    body: 'The Sangam corpus is the earliest surviving Tamil literature, conventionally dated to roughly 300 BCE-300 CE. It includes the Tolkappiyam, a foundational work on Tamil grammar and poetics.',
    tamil:
      'சங்க இலக்கியம் தமிழின் மிகத் தொன்மையான கிடைத்துள்ள இலக்கியத் தொகுப்பு; கி.மு. 300 - கி.பி. 300 காலப்பகுதியில் தோன்றியதாகக் கொள்ளப்படுகிறது. இலக்கணம் மற்றும் இலக்கிய நெறிகள் பற்றிய தொல்காப்பியம் இதில் அடங்கும்.',
    source: {
      label: 'Encyclopaedia Britannica - Sangam literature',
      url: 'https://www.britannica.com/topic/Sangam-literature',
    },
  },
  {
    id: 'thirukkural',
    englishTitle: 'Thirukkural',
    tamilTitle: 'திருக்குறள்',
    body: "Thiruvalluvar's Thirukkural is a classic Tamil text of 1,330 couplets arranged in 133 chapters, traditionally grouped into three books on virtue, wealth and love. It has been translated into many languages.",
    tamil:
      'திருவள்ளுவர் அருளிய திருக்குறள் 133 அதிகாரங்களில் 1,330 குறட்பாக்களைக் கொண்ட தமிழ்ச் செம்மொழி நூல்; அறம், பொருள், காமம் எனும் மூன்று பால்களாக அமைந்தது. பல மொழிகளில் மொழிபெயர்க்கப்பட்டுள்ளது.',
    source: {
      label: 'Encyclopaedia Britannica - Tirukkural',
      url: 'https://www.britannica.com/topic/Tirukkural',
    },
  },
  {
    id: 'chola-temples',
    englishTitle: 'Great Living Chola Temples',
    tamilTitle: 'பெரும் வாழும் சோழர் கோயில்கள்',
    body: "The Brihadisvara Temple at Thanjavur was built under the Chola king Rajaraja I and consecrated around 1010 CE. UNESCO inscribed it in 1987 and extended the World Heritage site in 2004 to include the Chola temples at Gangaikondacholapuram and Darasuram.",
    tamil:
      "தஞ்சாவூர் பிரகதீஸ்வரர் கோயில் சோழ மன்னன் முதலாம் ராஜராஜனால் கட்டப்பட்டு கி.பி. 1010-ஆம் ஆண்டளவில் கும்பாபிஷேகம் செய்யப்பட்டது. கங்கைகொண்டசோழபுரம், தாராசுரம் கோயில்களுடன் இது 1987-இல் யுனெஸ்கோ உலகப் பாரம்பரியச் சின்னமான 'பெரும் வாழும் சோழர் கோயில்கள்' ஆகும்.",
    source: {
      label: 'UNESCO World Heritage Centre - Great Living Chola Temples',
      url: 'https://whc.unesco.org/en/list/250/',
    },
  },
  {
    id: 'mamallapuram',
    englishTitle: 'Monuments at Mamallapuram',
    tamilTitle: 'மாமல்லபுரம் நினைவுச்சின்னங்கள்',
    body: "The Group of Monuments at Mahabalipuram (Mamallapuram) was created by the Pallava dynasty in the 7th and 8th centuries CE. Its rock-cut rathas, mandapas, the Shore Temple and the great open-air relief known as the Descent of the Ganges led to its UNESCO inscription in 1984.",
    tamil:
      "மாமல்லபுரம் (மகாபலிபுரம்) நினைவுச்சின்னங்கள் 7, 8-ஆம் நூற்றாண்டுகளில் பல்லவ மன்னர்களால் பாறைகளில் செதுக்கப்பட்டவை. ரதங்கள், மண்டபங்கள், கடற்கரைக் கோயில், 'கங்கை அவதரம்' என்ற பிரமாண்ட புடைப்புச் சிற்பம் ஆகியவற்றுக்காக 1984-இல் யுனெஸ்கோ பட்டியலில் சேர்க்கப்பட்டது.",
    source: {
      label: 'UNESCO World Heritage Centre - Group of Monuments at Mahabalipuram',
      url: 'https://whc.unesco.org/en/list/249/',
    },
  },
  {
    id: 'pongal',
    englishTitle: 'Pongal harvest festival',
    tamilTitle: 'பொங்கல் அறுவடைத் திருநாள்',
    body: 'Pongal is a Tamil harvest festival held in mid-January, at the start of the Tamil month of Thai. It is dedicated to the Sun and to cattle, and is celebrated across Tamil Nadu and by Tamil communities around the world.',
    tamil:
      'பொங்கல் தை மாதத் தொடக்கத்தில், ஜனவரி நடுவில் கொண்டாடப்படும் தமிழர் அறுவடைத் திருநாள். சூரியனுக்கும் கால்நடைகளுக்கும் காணிக்கையாக இது தமிழ்நாடு முழுவதும், உலகெங்கும் உள்ள தமிழ்ச் சமூகங்களிலும் கொண்டாடப்படுகிறது.',
    source: {
      label: 'Encyclopaedia Britannica - Pongal',
      url: 'https://www.britannica.com/topic/Pongal',
    },
  },
];

const SOURCES: readonly { label: string; url: string }[] = [
  {
    label: 'Encyclopaedia Britannica - Tamil language',
    url: 'https://www.britannica.com/topic/Tamil-language',
  },
  {
    label: 'Encyclopaedia Britannica - Sangam literature',
    url: 'https://www.britannica.com/topic/Sangam-literature',
  },
  {
    label: 'Encyclopaedia Britannica - Tirukkural',
    url: 'https://www.britannica.com/topic/Tirukkural',
  },
  {
    label: 'Encyclopaedia Britannica - Pongal',
    url: 'https://www.britannica.com/topic/Pongal',
  },
  {
    label: 'UNESCO World Heritage Centre - Great Living Chola Temples',
    url: 'https://whc.unesco.org/en/list/250/',
  },
  {
    label: 'UNESCO World Heritage Centre - Group of Monuments at Mahabalipuram',
    url: 'https://whc.unesco.org/en/list/249/',
  },
];

export default function HandbookPage7() {
  return (
    <div className="space-y-4" data-handbook-page="tamil-heritage">
      <div className="border-b border-[#d4a037]/25 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <Landmark className="h-4 w-4 text-[#f4c55b]" aria-hidden="true" />
          <h3 className="text-base font-bold text-[#f4c55b]">{t('heritage.title')}</h3>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[#b8a88a]">{t('heritage.intro')}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {TAMIL_HERITAGE_FACTS.map((fact) => (
          <article
            key={fact.id}
            className="space-y-2 rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5"
          >
            <div className="flex items-start gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#332213] text-[#f4c55b]">
                <ScrollText className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-[#f2ece1]">{fact.englishTitle}</h4>
                <span
                  lang="ta"
                  className="block text-[11px] font-semibold text-[#f4c55b]"
                >
                  {fact.tamilTitle}
                </span>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-[#d6cdbd]">{fact.body}</p>
            <p lang="ta" className="text-[11px] leading-relaxed text-[#b8a88a]">
              {fact.tamil}
            </p>
            <a
              href={fact.source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-start gap-1 text-[10px] font-medium text-[#4ad295] underline decoration-[#4ad295]/40 underline-offset-2 hover:text-[#7ee7bf]"
            >
              <span>Source: {fact.source.label}</span>
              <ExternalLink className="mt-0.5 h-2.5 w-2.5 shrink-0" aria-hidden="true" />
            </a>
          </article>
        ))}
      </div>

      <section className="rounded-xl border border-[#d4a037]/30 bg-[#18120c] p-3.5">
        <h4 className="text-xs font-bold text-[#f4c55b]">{t('heritage.sources')}</h4>
        <p className="mt-1 text-[10px] leading-relaxed text-[#9c8d76]">
          {t('heritage.sourcesNote')}
        </p>
        <ul className="mt-2 space-y-1.5">
          {SOURCES.map((source, index) => (
            <li key={source.url} className="flex items-start gap-1.5 text-[10px] leading-snug">
              <span className="font-mono-tabular shrink-0 text-[#d4a037]">
                [{index + 1}]
              </span>
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-start gap-1 text-[#c7b99c] underline decoration-[#d4a037]/30 underline-offset-2 hover:text-[#f4c55b]"
              >
                <span>{source.label}</span>
                <ExternalLink className="mt-0.5 h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
