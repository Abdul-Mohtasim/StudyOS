"use strict";

// The word lists for Word Match. Everything here is original wording written for StudyOS.
// One line = one pair "left|right" with an optional third part: a TAG. Two pairs with the same tag are never in the same round,
// because a student could honestly match them the other way round (for example "big|large" and "huge|enormous").
// Level 1 is the easiest, level 9 the hardest. A round at level N draws from levels N-1 and N (and a neighbour or two when it needs more).

const MEAN = [
`angry|feeling very mad
empty|with nothing inside
teacher|a person who helps you learn
kitchen|a room for cooking food
hungry|needing to eat
gift|something you give a person
neighbor|a person who lives near you
weather|rain, sun, wind or snow
pocket|a small bag sewn in clothes
sleepy|ready to go to bed`,
`borrow|take it and give it back later
whisper|to speak very quietly
ticket|paper that lets you enter or travel
crowded|full of too many people
invite|ask someone to come to an event
cheap|not costing much money
village|a very small town
medicine|something you take to feel better
ladder|steps you climb to reach high places
fabric|cloth used to make clothes`,
`accident|a bad thing that happens by chance
decide|to choose after thinking
escape|to get away from a place
harvest|to gather crops from the fields
honest|always telling the truth
customer|a person who buys things
passenger|a person travelling in a vehicle
scientist|a person who studies nature
blanket|a warm cover for a bed
unique|the only one of its kind`,
`ambition|a strong wish to succeed
celebrate|to enjoy a special day with joy
disaster|an event that causes great harm
envy|wanting what someone else has
frequent|happening often
gradual|happening slowly, step by step
inspect|to look at something closely
journal|a book for writing daily notes
postpone|to move to a later time
volunteer|a person who helps without pay`,
`accurate|exactly correct
adapt|to change to fit a new situation
benefit|a good result or advantage
consequence|the result of an action
contrast|a clear difference between things
fluent|speaking smoothly and easily
hesitate|to pause before acting
inevitable|certain to happen
reliable|able to be trusted
sustain|to keep going over time`,
`abstract|existing as an idea, not a thing
advocate|to publicly support an idea
anticipate|to expect and prepare for
coherent|clear and well connected
deduce|to reach a conclusion from facts
elaborate|to explain in more detail
hypothesis|an idea that is to be tested
integrity|being honest with strong morals
negligent|failing to take proper care
resilient|able to recover quickly`,
`arbitrary|based on whim, not reason
cynical|doubting that people are sincere
dilemma|a hard choice between two options
exacerbate|to make a problem worse
futile|having no chance of success
inherent|a natural, permanent part
juxtapose|to place side by side to compare
paradox|a statement that seems to contradict itself
scrutiny|careful and close examination
substantiate|to prove with evidence`,
`acrimony|bitter, angry feeling in words
clandestine|kept secret, often illegally
dichotomy|a split into two opposed parts
enigma|a person or thing hard to understand
fallacy|a false belief or faulty argument
idiosyncrasy|a person's own unusual habit
nuance|a very small difference in meaning
pinnacle|the highest point of success
proliferate|to increase quickly in number
vindicate|to clear from blame`,
`anachronism|something out of its proper time
axiom|a statement accepted as obviously true
capitulate|to give in after resisting
conundrum|a confusing and difficult problem
effervescent|bubbly; full of lively energy
expedient|useful for a purpose, though not ideal
intransigent|refusing to change one's views
obfuscate|to make unclear on purpose
quintessential|the most perfect example of a type
serendipity|finding good things by luck`,
];

const SYN = [
`big|large|bg
small|little|sm
fast|quick|sp
begin|start
end|finish
smart|clever
glad|happy
rich|wealthy|rc
shut|close
choose|pick`,
`error|mistake
trash|rubbish
hard|difficult
silent|quiet|qt
scared|afraid
assist|help
talk|speak
wrong|incorrect
shout|yell
pal|friend`,
`brave|courageous
hurry|rush|sp
reply|respond
sad|unhappy
show|display
huge|enormous|bg
tidy|neat
rude|impolite
fix|repair
wander|roam`,
`attempt|try
fortunate|lucky
observe|notice
vanish|disappear
enough|sufficient|am
hint|clue
odd|strange
damage|harm|hm
fake|counterfeit
gather|collect`,
`reluctant|unwilling
abundant|plentiful|am
conceal|hide
diligent|hardworking
fragile|delicate
genuine|authentic
modest|humble
obstacle|barrier|ob
persuade|convince
ponder|contemplate`,
`candid|frank
frugal|thrifty
mundane|ordinary
serene|tranquil
vital|essential
prosperous|thriving|rc
hinder|obstruct|ob
vague|unclear|vg
conspicuous|noticeable
tedious|boring`,
`ephemeral|fleeting
ubiquitous|omnipresent
lucid|coherent
eloquent|articulate
benevolent|charitable|gn
pragmatic|practical
lament|mourn
scrutinize|examine
tenacious|persistent|st
mitigate|alleviate`,
`ostentatious|showy
taciturn|reticent|qt
ameliorate|improve
belligerent|hostile|ag
capricious|fickle
gregarious|sociable
laconic|concise|fw
obsequious|servile
perfunctory|cursory
inundate|flood`,
`sycophant|flatterer
equivocal|ambiguous|vg
recalcitrant|obstinate|st
pernicious|destructive|hm
ebullient|exuberant
magnanimous|generous|gn
sanguine|optimistic
perspicacious|astute
truculent|aggressive|ag
vacillate|waver`,
];

const ANT = [
`hot|cold
up|down
early|late
full|empty
day|night
old|new
hard|soft
clean|dirty
tall|short
wet|dry`,
`always|never
borrow|lend
win|lose|wn
buy|sell
strong|weak
heavy|light
arrive|depart
noisy|quiet
public|private
love|hate`,
`increase|decrease|gr
victory|defeat|wn
generous|selfish
include|exclude
accept|reject
expand|shrink|gr
optimist|pessimist
ancient|modern
tight|loose
visible|invisible|vi`,
`permanent|temporary|pm
simple|complex
praise|criticize
success|failure|wn
natural|artificial
innocent|guilty
major|minor
advance|retreat
freedom|slavery
rise|fall`,
`abundant|scarce
voluntary|compulsory
vague|precise
ascend|descend
transparent|opaque|vi
humble|arrogant|hu
rigid|flexible
fertile|barren
diligent|lazy
conceal|reveal`,
`benevolent|malevolent
frugal|extravagant|fr
mundane|extraordinary
serene|turbulent
candid|deceitful
ambiguous|explicit
tedious|fascinating
hinder|facilitate
obscure|famous
superficial|profound`,
`ephemeral|enduring|pm
lucid|confused
pragmatic|idealistic
meticulous|careless
mitigate|aggravate|mt
eloquent|inarticulate
gregarious|reclusive
verbose|concise|fw
ostentatious|unassuming|hu
tenacious|yielding`,
`ameliorate|exacerbate|mt
belligerent|peaceable
capricious|steady
taciturn|talkative
prudent|reckless
zenith|nadir
ardent|apathetic
lethargic|energetic
copious|meager
obsequious|domineering`,
`sanguine|despondent
magnanimous|petty
recalcitrant|compliant
perspicacious|obtuse
mendacious|truthful
ebullient|morose
pernicious|beneficial
fastidious|slovenly
austere|lavish|fr
vacillate|resolve`,
];

const IDIOM = [
``,
``,
`piece of cake|very easy
break the ice|start a friendly talk
under the weather|feeling slightly ill
once in a blue moon|very rarely`,
`hit the books|study hard|wk
spill the beans|reveal a secret
cost an arm and a leg|be very expensive
call it a day|stop working for now|stp`,
`bite the bullet|face something unpleasant bravely
burn the midnight oil|work late into the night|wk
the ball is in your court|it is your turn to act
on the fence|unable to decide`,
`cut corners|do something cheaply or carelessly
go the extra mile|make more effort than needed
back to square one|start again from the beginning
a blessing in disguise|a good thing that seemed bad`,
`burn bridges|ruin relationships for good
the last straw|the final problem that is too much
hit the nail on the head|be exactly right
see eye to eye|completely agree`,
`throw in the towel|give up|stp
beat around the bush|avoid the main point
a double-edged sword|having good and bad effects
read between the lines|find the hidden meaning`,
`the elephant in the room|an obvious problem nobody mentions
a Pyrrhic victory|a win that costs too much
walk on eggshells|be extremely careful with someone
the tip of the iceberg|a small visible part of a big problem`,
];

// English word -> Urdu meaning (the Urdu side is one clear everyday word, never a long phrase)
const URDU = [
`water|پانی
house|گھر
book|کتاب
friend|دوست
school|اسکول
mother|ماں
father|باپ
food|کھانا
sun|سورج
moon|چاند
tree|درخت
bird|پرندہ`,
`teacher|استاد
student|طالب علم
morning|صبح
evening|شام
market|بازار
road|سڑک
river|دریا
mountain|پہاڑ
flower|پھول
doctor|ڈاکٹر
kitchen|باورچی خانہ
window|کھڑکی`,
`happy|خوش
sad|اداس
brave|بہادر
clever|ہوشیار
honest|ایماندار
beautiful|خوبصورت
strong|مضبوط
weak|کمزور
rich|امیر
poor|غریب
quick|تیز
slow|آہستہ`,
`journey|سفر
time|وقت
question|سوال
answer|جواب
lesson|سبق
exam|امتحان
result|نتیجہ
hardworking|محنتی
health|صحت
weather|موسم
hospital|ہسپتال
library|کتب خانہ`,
`knowledge|علم
patience|صبر
courage|ہمت
effort|کوشش
success|کامیابی
failure|ناکامی
promise|وعدہ
truth|سچ
lie|جھوٹ
kindness|مہربانی
freedom|آزادی
respect|عزت`,
`government|حکومت
country|ملک
citizen|شہری
law|قانون
justice|انصاف
peace|امن
war|جنگ
history|تاریخ
culture|ثقافت
language|زبان
education|تعلیم
society|معاشرہ`,
`environment|ماحول
pollution|آلودگی
energy|توانائی
economy|معیشت
population|آبادی
research|تحقیق
discovery|دریافت
invention|ایجاد
opinion|رائے
evidence|ثبوت
responsibility|ذمہ داری
opportunity|موقع`,
`determination|عزم
generosity|سخاوت
loyalty|وفاداری
wisdom|دانائی
humility|عاجزی
gratitude|شکرگزاری
ignorance|جہالت
poverty|غربت
prosperity|خوشحالی
talent|صلاحیت
discipline|نظم و ضبط
honour|عزت و وقار`,
`hypocrisy|منافقت
arrogance|تکبر
jealousy|حسد
forgiveness|معافی
cruelty|ظلم
mercy|رحم
betrayal|غداری
corruption|بدعنوانی
ethics|اخلاقیات
sacrifice|قربانی
perseverance|استقامت
generous|فیاض`,
];

const KINDS = {
  mean: { en: true, title: "Match each word with its meaning", src: MEAN },
  syn: { en: true, title: "Match the words that mean the same", src: SYN },
  ant: { en: true, title: "Match the opposites", src: ANT },
  idiom: { en: true, title: "Match each saying with its meaning", src: IDIOM },
  ur: { en: false, title: "Match each English word with its Urdu meaning", src: URDU },
};

// Subject sets: every subject becomes its own kind "s_<key>". Three blocks (easy, medium, hard) are spread over the nine levels.
const { SUBJECTS } = require("./wordSubjects");
const SUBJECT_KINDS = {};
for (const [key, def] of Object.entries(SUBJECTS)) {
  const t = def.tiers;
  KINDS["s_" + key] = { en: true, subject: key, title: `${def.title}: match each term with its meaning`, src: [t[0], t[0], t[0], t[1], t[1], t[1], t[2], t[2], t[2]] };
  SUBJECT_KINDS[key] = "s_" + key;
}
const SUBJECT_LIST = Object.entries(SUBJECTS).map(([key, def]) => ({ key, title: def.title, icon: def.icon, kind: "s_" + key }));

// Parsed once: kind -> level (1..9) -> [{ a, b, t }]
const BANK = {};
for (const [kind, def] of Object.entries(KINDS)) {
  BANK[kind] = def.src.map((block) =>
    String(block).split("\n").map((l) => l.trim()).filter(Boolean).map((line) => {
      const p = line.split("|");
      return { a: p[0].trim(), b: p[1].trim(), t: p[2] ? p[2].trim() : "" };
    })
  );
}

module.exports = { BANK, KINDS, SUBJECT_KINDS, SUBJECT_LIST };
