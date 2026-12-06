"use strict";

// Subject word sets for Word Match (original wording written for StudyOS).
// One line = one pair "left|right". Each subject has 3 blocks: easy, medium, hard. They are spread over the 9 levels
// (levels 1-3 use the easy block, 4-6 the medium one, 7-9 the hard one).

const SUBJECTS = {
  bio: { title: "Biology", icon: "🌱", tiers: [
`cell|basic unit of life
root|part of a plant that takes in water
leaf|part of a plant that makes food
stem|holds up a plant and carries water
seed|grows into a new plant
bone|hard part of the skeleton
heart|organ that pumps blood
lung|organ used for breathing
brain|organ that controls the body
stomach|organ that digests food
skin|largest organ covering the body
herbivore|animal that eats only plants
carnivore|animal that eats only meat
omnivore|animal that eats plants and meat
habitat|place where an organism lives
mammal|animal that feeds milk to its young
reptile|cold-blooded animal with scales
amphibian|animal that lives on land and in water
insect|animal with six legs
petal|colourful part of a flower
pollen|powder that helps flowers reproduce
fruit|part of a plant that holds the seeds
muscle|tissue that helps the body move
blood|liquid that carries oxygen around the body`,
`photosynthesis|plants making food using sunlight
chlorophyll|green pigment in leaves
respiration|process that releases energy from food
nucleus|control centre of a cell
mitochondria|part of a cell that releases energy
chloroplast|part of a plant cell that captures light
ecosystem|living things and their environment
food chain|order in which energy passes between organisms
predator|animal that hunts other animals
prey|animal that is hunted
producer|organism that makes its own food
decomposer|organism that breaks down dead matter
pollination|moving pollen from flower to flower
germination|a seed beginning to grow
digestion|breaking down food in the body
enzyme|protein that speeds up reactions
artery|vessel carrying blood away from the heart
vein|vessel carrying blood to the heart
capillary|tiny blood vessel
haemoglobin|protein in red cells that carries oxygen
vertebrate|animal with a backbone
invertebrate|animal without a backbone
adaptation|feature that helps survival in a habitat
transpiration|loss of water vapour from leaves`,
`osmosis|movement of water through a membrane
diffusion|spreading of particles from high to low concentration
DNA|molecule that carries genetic information
gene|unit of heredity
chromosome|structure that carries genes
mitosis|cell division making two identical cells
meiosis|cell division making sex cells
allele|a version of a gene
genotype|genetic makeup of an organism
phenotype|observable features of an organism
natural selection|survival of the best adapted
mutation|change in DNA
antibody|protein that fights pathogens
antigen|substance that triggers an immune response
vaccine|substance that trains the immune system
homeostasis|keeping internal conditions steady
neuron|nerve cell
synapse|gap between two neurons
hormone|chemical messenger in the blood
insulin|hormone that lowers blood sugar
ribosome|where proteins are made in the cell
biodiversity|variety of life in an area
symbiosis|two species living closely together
pathogen|microorganism that causes disease
xylem|tissue carrying water up a plant
phloem|tissue carrying sugars in a plant`
  ] },
  chem: { title: "Chemistry", icon: "🧪", tiers: [
`H|hydrogen
O|oxygen
C|carbon
N|nitrogen
Na|sodium
Cl|chlorine
Fe|iron
Au|gold
Ag|silver
Cu|copper
He|helium
Ca|calcium
K|potassium
S|sulphur
solid|state of matter with a fixed shape
liquid|state of matter that flows
gas|state of matter that fills its container
melting|solid turning into liquid
boiling|liquid turning into gas
freezing|liquid turning into solid
mixture|substances mixed but not joined
atom|smallest unit of an element
H2O|water
CO2|carbon dioxide`,
`proton|positive particle in the nucleus
electron|negative particle around the nucleus
neutron|particle with no charge
element|substance made of one kind of atom
compound|substance made of joined elements
molecule|two or more atoms bonded together
acid|substance with a pH below 7
alkali|a base that dissolves in water
neutral|a pH of exactly 7
indicator|substance that changes colour with pH
NaCl|common salt
HCl|hydrochloric acid
NaOH|sodium hydroxide
CH4|methane
O2|oxygen gas
evaporation|liquid slowly changing to gas
condensation|gas changing to liquid
filtration|separating a solid from a liquid
distillation|separating liquids by boiling point
catalyst|substance that speeds up a reaction
metal|shiny element that conducts heat
non-metal|element that is usually a poor conductor
rusting|iron reacting with oxygen and water
combustion|burning in oxygen`,
`isotope|atoms of one element with different neutrons
ion|atom with an electric charge
ionic bond|bond formed by transfer of electrons
covalent bond|bond formed by sharing electrons
oxidation|loss of electrons
reduction|gain of electrons
electrolysis|splitting a compound using electricity
exothermic|reaction that releases heat
endothermic|reaction that absorbs heat
mole|amount of substance containing 6.02×10²³ particles
valency|combining power of an atom
alloy|mixture of a metal with another element
polymer|long chain of repeated units
alkane|hydrocarbon with only single bonds
alkene|hydrocarbon with a double bond
esterification|acid and alcohol forming an ester
titration|finding concentration by adding a solution
equilibrium|forward and backward reactions at equal rate
periodic table|chart that arranges the elements
noble gas|unreactive gas in Group 18
halogen|reactive non-metal in Group 17
displacement|a more reactive element replacing another
saponification|making soap from fat and alkali
molarity|moles of solute per litre`
  ] },
  phy: { title: "Physics", icon: "⚡", tiers: [
`force|a push or a pull
gravity|force that pulls objects to Earth
friction|force that slows moving surfaces
speed|distance travelled in a given time
energy|ability to do work
light|form of energy that lets us see
sound|vibrations that we hear
heat|energy that moves from hot to cold
magnet|object that attracts iron
circuit|complete path for electric current
battery|stores chemical energy for a circuit
shadow|dark area where light is blocked
reflection|light bouncing off a surface
mirror|smooth surface that reflects light
echo|sound reflected from a surface
thermometer|instrument that measures temperature
weight|force of gravity on an object
mass|amount of matter in an object
conductor|material that lets electricity pass
insulator|material that does not let electricity pass
bulb|device that gives light in a circuit
switch|opens or closes a circuit
pulley|wheel used to lift loads
lever|bar that turns on a pivot`,
`velocity|speed in a given direction
acceleration|rate of change of velocity
momentum|mass multiplied by velocity
inertia|tendency of an object to resist change in motion
pressure|force on a unit area
density|mass per unit volume
work|force multiplied by distance moved
power|rate of doing work
refraction|bending of light as it changes medium
wavelength|distance between two wave crests
frequency|number of waves per second
amplitude|maximum displacement of a wave
current|flow of electric charge
voltage|energy given to each unit of charge
resistance|opposition to electric current
ammeter|instrument that measures current
voltmeter|instrument that measures voltage
kinetic energy|energy of motion
potential energy|stored energy due to position
conduction|heat travelling through a solid
convection|heat travelling through a fluid
radiation|heat travelling as waves
newton|unit of force
joule|unit of energy`,
`Newton's first law|an object stays at rest unless a force acts
Newton's third law|every action has an equal and opposite reaction
Ohm's law|V = IR
watt|one joule per second
hertz|one cycle per second
pascal|one newton per square metre
terminal velocity|steady speed when drag equals weight
centripetal force|force pulling an object toward the centre of a circle
diffraction|waves spreading around an obstacle
total internal reflection|light fully reflected inside a denser medium
Doppler effect|change in frequency due to relative motion
photon|packet of light energy
half-life|time for half the nuclei to decay
nuclear fission|splitting of a heavy nucleus
nuclear fusion|joining of light nuclei
capacitor|component that stores electric charge
transformer|device that changes alternating voltage
induction|making a current using a changing magnetic field
specific heat capacity|energy needed to warm 1 kg by 1 °C
escape velocity|speed needed to leave a planet's gravity
red shift|light from distant galaxies stretching
semiconductor|material between conductor and insulator
projectile|object moving under gravity alone
torque|turning effect of a force`
  ] },
  math: { title: "Maths", icon: "➗", tiers: [
`triangle|shape with three sides
square|shape with four equal sides and right angles
circle|round shape with no corners
rectangle|shape with four sides and four right angles
pentagon|shape with five sides
hexagon|shape with six sides
octagon|shape with eight sides
sum|result of adding
difference|result of subtracting
product|result of multiplying
quotient|result of dividing
even|a number divisible by 2
odd|a number not divisible by 2
perimeter|distance around a shape
area|space inside a shape
half|one of two equal parts
digit|a single numeral from 0 to 9
decimal|number with a point and a fractional part
fraction|part of a whole
angle|space between two lines that meet
cube|solid with six square faces
sphere|solid shaped like a ball
cone|solid with a circular base and a point
cylinder|solid with two circular ends`,
`numerator|top number of a fraction
denominator|bottom number of a fraction
prime number|number with exactly two factors
factor|number that divides exactly into another
multiple|result of multiplying a number by an integer
percentage|a number out of one hundred
ratio|comparison of two quantities
average|sum of values divided by how many
median|middle value in an ordered list
mode|most frequent value
range|highest value minus lowest value
equation|statement that two things are equal
variable|a letter standing for an unknown number
radius|distance from the centre to the edge
diameter|distance across a circle through the centre
circumference|distance around a circle
acute angle|angle less than 90°
obtuse angle|angle between 90° and 180°
right angle|angle of exactly 90°
parallel|lines that never meet
perpendicular|lines that meet at 90°
volume|space inside a solid
symmetry|when a shape looks the same after a flip or turn
negative number|number less than zero`,
`hypotenuse|longest side of a right-angled triangle
Pythagoras|a² + b² = c²
quadratic|equation with x squared as its highest power
gradient|steepness of a line
intercept|where a line crosses an axis
integer|a whole number, positive or negative
irrational number|number that cannot be written as a fraction
coefficient|number multiplied by a variable
polynomial|expression with several terms of powers
logarithm|the power to which a base is raised
sine|opposite divided by hypotenuse
cosine|adjacent divided by hypotenuse
tangent|opposite divided by adjacent
derivative|rate of change of a function
integral|area under a curve
probability|chance that an event happens
standard deviation|measure of how spread out data is
simultaneous equations|two equations solved together
vector|quantity with size and direction
matrix|rectangular array of numbers
sequence|an ordered list of numbers
arithmetic progression|sequence with a constant difference
geometric progression|sequence with a constant ratio
factorial|product of all whole numbers down to 1`
  ] },
  cs: { title: "Computer", icon: "💻", tiers: [
`keyboard|device used to type
mouse|device used to point and click
monitor|screen that shows the output
printer|device that prints on paper
CPU|the brain of the computer
RAM|temporary memory used while working
file|a saved piece of work
folder|a place that holds files
icon|a small picture that stands for a program
password|secret word that protects an account
internet|worldwide network of computers
website|collection of web pages
email|message sent over the internet
browser|program used to visit websites
download|copy a file from the internet
upload|send a file to the internet
software|programs that run on a computer
hardware|physical parts of a computer
virus|harmful program that spreads
scanner|device that copies paper into digital form
speaker|device that outputs sound
USB|port used to plug in devices
save|store your work
delete|remove a file`,
`algorithm|step-by-step instructions to solve a problem
program|a set of instructions for a computer
bug|an error in a program
variable|named place that stores a value
loop|code that repeats
condition|code that makes a decision
function|a reusable block of code
database|organised store of data
network|computers connected together
router|device that directs network traffic
firewall|security system that blocks threats
encryption|scrambling data to keep it secret
operating system|software that manages the computer
bit|smallest unit of data
byte|eight bits
pixel|smallest dot of an image
HTML|language used to build web pages
CSS|language used to style web pages
URL|address of a web page
cloud storage|saving files on remote servers
phishing|fake messages that steal information
backup|a spare copy of data
binary|number system using only 0 and 1
compiler|translates code into machine language`,
`recursion|a function that calls itself
array|ordered list of values
object|data with properties and methods
API|way for programs to talk to each other
SQL|language for querying databases
Python|a popular high-level programming language
JavaScript|language that makes web pages interactive
Git|tool for tracking code changes
IP address|number that identifies a device on a network
DNS|system that turns names into IP addresses
HTTP|protocol used to transfer web pages
bandwidth|amount of data that can be sent per second
latency|delay before data starts to transfer
machine learning|computers learning patterns from data
artificial intelligence|machines that imitate human thinking
cache|fast store of recently used data
stack|last in, first out structure
queue|first in, first out structure
sorting|arranging data in order
debugging|finding and fixing errors
open source|software with public code
blockchain|shared ledger of linked records
virtual memory|disk space used as extra RAM
pseudocode|plain-language outline of a program`
  ] },
  geo: { title: "Geography", icon: "🌍", tiers: [
`continent|one of Earth's seven large land masses
ocean|a huge body of salt water
river|water flowing to the sea
mountain|very high landform
desert|dry land with little rain
island|land surrounded by water
lake|water surrounded by land
valley|low land between hills
equator|imaginary line around the middle of Earth
north pole|the northernmost point on Earth
compass|tool that shows direction
map|drawing of an area
globe|model of the Earth
forest|large area of trees
volcano|mountain that can erupt lava
coast|land next to the sea
peninsula|land surrounded by water on three sides
plain|large flat area of land
glacier|slow-moving river of ice
waterfall|water falling from a height
capital|the main city of a country
climate|usual weather of a place
season|one of four parts of the year
Asia|the largest continent`,
`latitude|distance north or south of the equator
longitude|distance east or west of the prime meridian
tropic|region near the equator
tundra|cold treeless region
rainforest|dense forest with heavy rainfall
delta|land formed where a river meets the sea
erosion|wearing away of land
tectonic plate|large moving slab of the Earth's crust
earthquake|shaking of the ground
tsunami|giant sea wave caused by an earthquake
monsoon|seasonal wind bringing heavy rain
plateau|high flat land
canyon|deep valley with steep sides
atmosphere|layer of gases around Earth
population density|people per square kilometre
urban|relating to a city
rural|relating to the countryside
migration|movement of people to live elsewhere
export|goods sold to another country
import|goods bought from another country
renewable energy|energy that does not run out
deforestation|clearing of forests
irrigation|watering land for crops
GIS|computer system for mapping data`,
`Mount Everest|highest mountain above sea level
Nile|longest river in Africa
Amazon|largest rainforest on Earth
Sahara|largest hot desert
Pacific|largest ocean
Dead Sea|lowest point on land
K2|second highest mountain in the world
Indus|longest river in Pakistan
Himalayas|mountain range that includes Everest
Greenwich|where the prime meridian passes
Tropic of Cancer|latitude 23.5° north
Tropic of Capricorn|latitude 23.5° south
Arctic Circle|latitude 66.5° north
Ring of Fire|zone of volcanoes around the Pacific
Great Barrier Reef|largest coral reef system
Mariana Trench|deepest part of the ocean
Antarctica|coldest continent
Mediterranean|sea between Europe and Africa
Gulf Stream|warm Atlantic ocean current
El Niño|warming of Pacific waters that changes weather
prime meridian|0° line of longitude
isobar|line joining places of equal pressure
contour line|line joining places of equal height
scale|relation between map distance and real distance
meander|bend in a river
ox-bow lake|lake formed from a cut-off river bend`
  ] },
  gk: { title: "Countries", icon: "🏙️", tiers: [
`Pakistan|Islamabad
India|New Delhi
China|Beijing
Japan|Tokyo
Egypt|Cairo
France|Paris
Italy|Rome
Germany|Berlin
Spain|Madrid
Turkey|Ankara
Saudi Arabia|Riyadh
Iran|Tehran
Afghanistan|Kabul
Bangladesh|Dhaka
Russia|Moscow
United Kingdom|London
Canada|Ottawa
Australia|Canberra
Brazil|Brasília
Argentina|Buenos Aires
Nepal|Kathmandu
Sri Lanka|Colombo
Indonesia|Jakarta
Greece|Athens`,
`United States|Washington, D.C.
Mexico|Mexico City
South Africa|Pretoria
Nigeria|Abuja
Kenya|Nairobi
Morocco|Rabat
Malaysia|Kuala Lumpur
Thailand|Bangkok
Vietnam|Hanoi
South Korea|Seoul
Iraq|Baghdad
Syria|Damascus
Jordan|Amman
Lebanon|Beirut
Qatar|Doha
United Arab Emirates|Abu Dhabi
Kuwait|Kuwait City
Oman|Muscat
Portugal|Lisbon
Netherlands|Amsterdam
Sweden|Stockholm
Norway|Oslo
Poland|Warsaw
Ukraine|Kyiv`,
`Kazakhstan|Astana
Uzbekistan|Tashkent
Azerbaijan|Baku
Myanmar|Naypyidaw
Philippines|Manila
New Zealand|Wellington
Chile|Santiago
Peru|Lima
Colombia|Bogotá
Venezuela|Caracas
Ethiopia|Addis Ababa
Ghana|Accra
Tanzania|Dodoma
Algeria|Algiers
Tunisia|Tunis
Libya|Tripoli
Sudan|Khartoum
Austria|Vienna
Switzerland|Bern
Hungary|Budapest
Czech Republic|Prague
Ireland|Dublin
Finland|Helsinki
Bhutan|Thimphu
Maldives|Malé
Mongolia|Ulaanbaatar`
  ] },
  pak: { title: "Pakistan Studies", icon: "🇵🇰", tiers: [
`Quaid-e-Azam|Muhammad Ali Jinnah
Allama Iqbal|national poet of Pakistan
14 August|Pakistan's Independence Day
23 March|Pakistan Day
Islamabad|capital of Pakistan
Karachi|largest city of Pakistan
Lahore|capital of Punjab
Peshawar|capital of Khyber Pakhtunkhwa
Quetta|capital of Balochistan
Punjab|most populous province
Sindh|province with Karachi
Balochistan|largest province by area
K2|highest mountain in Pakistan
Indus|longest river of Pakistan
Urdu|national language of Pakistan
markhor|national animal of Pakistan
jasmine|national flower of Pakistan
cricket|most popular sport in Pakistan
green|colour of the main part of the flag
white|colour of the stripe for minorities on the flag
crescent|moon symbol on the flag
Minar-e-Pakistan|monument in Lahore
Badshahi Mosque|Mughal mosque in Lahore
Faisal Mosque|large mosque in Islamabad`,
`Lahore Resolution|passed on 23 March 1940
Muslim League|party led by Jinnah
Liaquat Ali Khan|first Prime Minister of Pakistan
Sir Syed Ahmad Khan|founder of Aligarh Movement
Cabinet Mission|1946 British plan for India
Radcliffe|chairman of the boundary commission
Objectives Resolution|passed in 1949
1956|year of the first constitution
1973|year of the current constitution
Chaudhry Rahmat Ali|coined the name Pakistan
Fatima Jinnah|Mother of the Nation
Mohenjo-daro|ancient Indus city in Sindh
Harappa|ancient Indus city in Punjab
Taxila|ancient centre of learning near Islamabad
Khyber Pass|historic route to Afghanistan
Tarbela|large dam on the Indus
Mangla|large dam on the Jhelum
Gwadar|deep-sea port in Balochistan
CPEC|China–Pakistan Economic Corridor
Thar|desert in Sindh
Cholistan|desert in Punjab
Hunza|mountain valley in Gilgit-Baltistan
Karakoram|mountain range in the north
Wagah|border crossing with India`,
`Simla Conference|1945 talks between Wavell and Indian leaders
Pakistan Resolution|demanded separate Muslim states in 1940
Two-Nation Theory|Hindus and Muslims are two separate nations
Allahabad Address|Iqbal's 1930 speech about a Muslim state
Khilafat Movement|1919 movement to protect the Ottoman caliphate
Lucknow Pact|1916 agreement between the League and Congress
Fourteen Points|Jinnah's 1929 constitutional demands
Government of India Act 1935|gave provinces more self-rule
June 3 Plan|1947 plan for partition
Indian Independence Act|1947 law that created Pakistan
Nehru Report|1928 report rejected by Jinnah
Boundary Commission|body that drew the border in 1947
Tashkent Declaration|1966 agreement after the 1965 war
Simla Agreement|1972 agreement between Pakistan and India
Indus Waters Treaty|1960 water-sharing treaty
Raja Dahir|ruler defeated by Muhammad bin Qasim
Muhammad bin Qasim|conquered Sindh in 712
Mahmud of Ghazni|Ghaznavid ruler who raided India
Shah Waliullah|18th-century Muslim reformer
Aligarh Movement|promoted modern education for Muslims
Tehreek-e-Pakistan|movement that created Pakistan
Ayub Khan|Pakistan's first military ruler
Sir Zafarullah Khan|first foreign minister of Pakistan
Karakoram Highway|road linking Pakistan and China`
  ] },
  isl: { title: "Islamiat", icon: "🕌", tiers: [
`Quran|holy book of Islam
Ramadan|month of fasting
Eid-ul-Fitr|festival after Ramadan
Eid-ul-Adha|festival of sacrifice
Makkah|holy city with the Kaaba
Madinah|city of the Prophet's mosque
Salah|prayer five times a day
Zakat|giving a part of wealth to the poor
Sawm|fasting
Hajj|pilgrimage to Makkah
Shahada|declaration of faith
Fajr|prayer at dawn
Zuhr|prayer at midday
Asr|prayer in the afternoon
Maghrib|prayer at sunset
Isha|prayer at night
Jumuah|Friday congregational prayer
Wudu|washing before prayer
Imam|person who leads the prayer
Masjid|a mosque
Kaaba|house of Allah in Makkah
Adhan|call to prayer
Dua|a personal prayer
Sadaqah|voluntary charity`,
`Prophet Muhammad ﷺ|last prophet of Islam
Hijrah|migration from Makkah to Madinah
Badr|first great battle of Islam
Uhud|battle fought near Madinah in year 3 AH
Hira|cave where revelation began
Surah Al-Fatiha|opening chapter of the Quran
Surah Al-Baqarah|longest chapter of the Quran
Surah Al-Ikhlas|chapter about the oneness of Allah
Abu Bakr (RA)|first caliph of Islam
Umar (RA)|second caliph of Islam
Uthman (RA)|third caliph of Islam
Ali (RA)|fourth caliph of Islam
Khadijah (RA)|first wife of the Prophet ﷺ
Bilal (RA)|first muezzin of Islam
Tawheed|belief in the oneness of Allah
Risalah|belief in prophethood
Akhirah|belief in the life after death
Hadith|sayings and actions of the Prophet ﷺ
Sunnah|the way of the Prophet ﷺ
Jibreel (AS)|angel who brought revelation
Ibrahim (AS)|builder of the Kaaba with Ismail
Yusuf (AS)|prophet known for his dream and patience
Musa (AS)|prophet who received the Torah
Isa (AS)|prophet who received the Injil`,
`Fiqh|Islamic jurisprudence
Ijma|consensus of scholars
Qiyas|reasoning by analogy
Ijtihad|independent legal reasoning
Sharia|Islamic law
Khutbah|sermon of the Friday prayer
Mi'raj|the Prophet's ascent through the heavens
Isra|the Prophet's night journey to Jerusalem
Treaty of Hudaybiyyah|peace treaty in 6 AH
Conquest of Makkah|event in 8 AH when Makkah was taken peacefully
Farewell Sermon|the Prophet's last address at Arafat
Constitution of Madinah|first written agreement of the Islamic state
Battle of Khandaq|battle of the trench
Battle of Khaybar|battle in 7 AH
Tabuk|the Prophet's last expedition
Sahih Bukhari|a leading collection of hadith
Sahih Muslim|a leading collection of hadith by Imam Muslim
Abu Hanifa|founder of the Hanafi school
Imam Malik|author of Al-Muwatta
Imam Shafi'i|founder of the Shafi'i school
Imam Ahmad|founder of the Hanbali school
Rashidun|the four rightly guided caliphs
Umayyad|first dynasty after the Rashidun
Abbasid|dynasty that founded Baghdad`
  ] },
  gram: { title: "Grammar", icon: "✍️", tiers: [
`child|children
man|men
woman|women
foot|feet
tooth|teeth
mouse|mice
goose|geese
leaf|leaves
knife|knives
wolf|wolves
go|went
eat|ate
see|saw
run|ran
come|came
take|took
give|gave
write|wrote
sing|sang
swim|swam
buy|bought
bring|brought
sleep|slept
drink|drank`,
`sheep|sheep (plural)
person|people
ox|oxen
cactus|cacti
analysis|analyses
crisis|crises
phenomenon|phenomena
criterion|criteria
datum|data
bacterium|bacteria
speak|spoke
break|broke
choose|chose
forget|forgot
begin|began
drive|drove
fly|flew
grow|grew
know|knew
throw|threw
wear|wore
teach|taught
catch|caught
think|thought`,
`stand|stood
understand|understood
withdraw|withdrew
forbid|forbade
forgive|forgave
undertake|undertook
overcome|overcame
bear|bore
tear|tore
swear|swore
shrink|shrank
sink|sank
spring|sprang
strive|strove
weave|wove
arise|arose
bid|bade
bind|bound
bleed|bled
breed|bred
creep|crept
deal|dealt
dig|dug
lend|lent
shine|shone
sting|stung`
  ] },
  econ: { title: "Economics", icon: "📈", tiers: [
`need|something essential for life
want|something nice to have but not essential
goods|things you can touch and buy
services|work that one person does for another
money|what we use to buy things
price|the amount you pay for something
income|money a person earns
saving|keeping money for later
budget|a plan for earning and spending money
profit|money left after costs are paid
loss|when costs are more than earnings
demand|how much people want to buy
supply|how much of something is for sale
trade|buying and selling goods
tax|money paid to the government
bank|place that keeps money safe
loan|money borrowed that must be repaid
interest|the cost of borrowing money
consumer|a person who buys goods
producer|a person or firm that makes goods
scarcity|not having enough for everyone's wants
wages|payment for work done
market|a place where buyers meet sellers
currency|the money used in a country`,
`inflation|a general rise in prices
deflation|a general fall in prices
GDP|total value of goods and services a country makes
opportunity cost|the next best choice you give up
monopoly|one seller controls the whole market
competition|firms trying to win the same customers
recession|a period when the economy shrinks
unemployment|people who want work but cannot find it
subsidy|money the government gives to help a producer
tariff|a tax on imported goods
exchange rate|the price of one currency in another
budget deficit|government spends more than it earns
fiscal policy|government use of tax and spending
monetary policy|control of money supply and interest rates
equilibrium price|price where demand equals supply
elasticity|how much demand changes when price changes
specialisation|focusing on one type of work or product
division of labour|splitting a job into separate tasks
productivity|output made per worker or hour
entrepreneur|a person who starts a business and takes risks
capital|money and machines used to produce goods
labour|the work done by people
natural resources|materials that come from nature
standard of living|level of comfort people enjoy`,
`comparative advantage|producing at a lower opportunity cost
balance of payments|record of a country's trade with the world
stagflation|high inflation with high unemployment
fiscal deficit|yearly gap between spending and revenue
trade surplus|exports are worth more than imports
trade deficit|imports are worth more than exports
liquidity|how quickly an asset becomes cash
supply chain|network that moves goods from maker to buyer
oligopoly|a market with a few large sellers
perfect competition|many sellers of identical goods
public good|something everyone can use, like street lights
externality|a cost or benefit felt by a third party
price ceiling|a legal maximum price
price floor|a legal minimum price
Gini coefficient|a measure of income inequality
human capital|skills and knowledge of workers
multiplier effect|spending that creates more spending
cost-push inflation|prices rising because costs rise
demand-pull inflation|prices rising because demand is too high
devaluation|a fall in a currency's official value
privatisation|selling state-owned firms to private owners
sovereign debt|money a government owes
GNP|income earned by a country's citizens worldwide
Laffer curve|link between tax rates and tax revenue`
  ] },
  biz: { title: "Business", icon: "💼", tiers: [
`customer|a person who buys from a business
shop|a place where goods are sold
brand|a name or logo that people recognise
advertising|telling people about a product
product|something a business makes or sells
salary|fixed pay for a job each month
employee|a person who works for a business
employer|a person or firm that pays workers
owner|the person who owns a business
manager|a person who runs a team
service|work a business does for customers
sale|selling goods at a lower price
discount|a reduction in price
cost|the money spent to make or run something
customer service|helping customers with their needs
stock|goods a shop keeps ready to sell
supplier|a firm that provides goods to another firm
logo|a symbol that stands for a business
quality|how good a product is
delivery|bringing goods to the customer
cashier|a person who takes payment
receipt|proof of payment
partner|a person who owns a business with others
shareholder|a person who owns shares in a company`,
`sole trader|a business owned by one person
partnership|a business owned by two or more people
company|a business that is a separate legal body
franchise|permission to use a firm's name and system
marketing|everything done to promote and sell a product
target market|the group of customers a business aims at
market research|collecting information about customers
revenue|money a business earns from sales
fixed cost|a cost that stays the same as output changes
variable cost|a cost that changes with output
break-even|the point where revenue equals costs
cash flow|money moving in and out of a business
start-up|a new business just beginning
mission statement|a short description of a firm's purpose
SWOT analysis|strengths, weaknesses, opportunities and threats
logistics|planning how goods are moved and stored
e-commerce|buying and selling online
turnover|total sales in a period
overdraft|spending more than your account holds, with the bank's agreement
dividend|a share of profit paid to shareholders
recruitment|finding and hiring new staff
training|teaching staff new skills
competitor|a rival business
stakeholder|anyone affected by a business`,
`economies of scale|lower cost per unit as output grows
unique selling point|what makes a product different from others
market share|a firm's percentage of total sales in a market
liquidity ratio|a firm's ability to pay short-term debts
gross profit|sales minus the cost of goods sold
net profit|profit after all expenses
return on investment|profit compared with the money put in
merger|two firms joining into one
takeover|one firm buying control of another
outsourcing|paying another firm to do some work
just-in-time|receiving stock only when it is needed
lean production|cutting waste in making goods
quality control|checking products meet a standard
corporate social responsibility|a firm acting ethically toward society
venture capital|money invested in risky new firms
sole proprietorship|an unincorporated business owned by one person
limited liability|owners only lose what they invested
public limited company|a firm that can sell shares to the public
delegation|passing tasks to someone else
span of control|number of workers a manager supervises
brand loyalty|customers choosing the same brand repeatedly
product life cycle|stages a product goes through in the market
penetration pricing|low launch price to win customers fast
skimming|high launch price for a new product`
  ] },
  acc: { title: "Accounting", icon: "🧾", tiers: [
`asset|something a business owns that has value
liability|money a business owes to others
equity|the owner's share of the business
revenue|money earned from selling goods or services
expense|a cost of running the business
profit|revenue minus expenses
loss|when expenses are more than revenue
cash|money in notes, coins and bank
invoice|a bill sent to a customer
receipt|proof that payment was received
ledger|book that groups transactions by account
journal|book where transactions are first recorded
debit|an entry on the left side of an account
credit|an entry on the right side of an account
capital|money the owner puts into the business
drawings|money the owner takes out for personal use
stock|goods held for sale
debtor|a person who owes money to the business
creditor|a person the business owes money to
purchase|buying goods to sell
sale|selling goods to a customer
discount|a reduction in the price
bank statement|a record of bank transactions
petty cash|small money kept for minor expenses`,
`balance sheet|statement of assets, liabilities and equity
income statement|statement of revenue, expenses and profit
trial balance|list of all account balances to check totals
double entry|every transaction has a debit and a credit
depreciation|the fall in value of an asset over time
accounts receivable|money customers owe the business
accounts payable|money the business owes suppliers
accrual|an expense or income recognised before payment
prepayment|an expense paid in advance
current asset|an asset kept for less than a year
fixed asset|a long-term asset such as a machine
current liability|a debt due within a year
long-term liability|a debt due after more than a year
cost of goods sold|the cost of items that were sold
gross profit|sales minus cost of goods sold
net profit|gross profit minus other expenses
bad debt|money a customer will never pay
bank reconciliation|matching the cash book to the bank statement
cash book|record of cash and bank receipts and payments
returns inward|goods returned by customers
returns outward|goods returned to suppliers
carriage inwards|cost of delivering purchases to the business
provision|an amount set aside for a likely future cost
audit|an independent check of accounts`,
`accounting equation|assets = liabilities + equity
going concern|assuming a business will keep operating
prudence|do not overstate profit or assets
matching principle|record costs in the same period as the revenue
consistency|use the same methods from year to year
materiality|only significant items need separate reporting
straight-line method|equal depreciation each year
reducing balance method|depreciation as a percentage of the remaining value
goodwill|value of a firm's reputation above its assets
working capital|current assets minus current liabilities
current ratio|current assets divided by current liabilities
acid test ratio|quick assets divided by current liabilities
gross profit margin|gross profit as a percentage of sales
inventory turnover|how many times stock is sold in a period
FIFO|first in, first out stock valuation
LIFO|last in, first out stock valuation
weighted average cost|stock valued at an average price
suspense account|a temporary account for unexplained differences
contra entry|cash moved between cash and bank books
control account|a summary account of many ledger accounts
capital expenditure|spending on long-term assets
revenue expenditure|spending on day-to-day running costs
cash flow statement|statement of cash in and out
IFRS|international standards for financial reporting`
  ] },
  englit: { title: "English Literature", icon: "📚", tiers: [
`simile|a comparison using like or as
metaphor|saying one thing is another
personification|giving human traits to objects
alliteration|words that start with the same sound
onomatopoeia|a word that imitates a sound
hyperbole|a deliberate exaggeration
rhyme|words that end with the same sound
poem|writing arranged in lines and verses
stanza|a group of lines in a poem
author|the person who writes a book
character|a person in a story
setting|where and when a story happens
plot|the events of a story
theme|the main idea of a story
hero|the main good character
villain|a bad character in a story
narrator|the one who tells the story
fable|a short story with a moral
fairy tale|a magical story for children
novel|a long story in book form
drama|a story written to be acted
title|the name of a book
chapter|a section of a book
dialogue|characters speaking to each other`,
`Charles Dickens|Oliver Twist
Jane Austen|Pride and Prejudice
William Shakespeare|Romeo and Juliet
George Orwell|Animal Farm
Mark Twain|The Adventures of Tom Sawyer
Lewis Carroll|Alice's Adventures in Wonderland
Mary Shelley|Frankenstein
Emily Brontë|Wuthering Heights
Charlotte Brontë|Jane Eyre
Robert Louis Stevenson|Treasure Island
Daniel Defoe|Robinson Crusoe
Jonathan Swift|Gulliver's Travels
John Milton|Paradise Lost
Geoffrey Chaucer|The Canterbury Tales
Oscar Wilde|The Picture of Dorian Gray
Harper Lee|To Kill a Mockingbird
Rudyard Kipling|The Jungle Book
J.R.R. Tolkien|The Hobbit
Ernest Hemingway|The Old Man and the Sea
F. Scott Fitzgerald|The Great Gatsby
protagonist|the main character
antagonist|the character who opposes the hero
irony|saying the opposite of what is meant
oxymoron|two opposite words used together`,
`foreshadowing|hints about what will happen later
soliloquy|a character speaking thoughts aloud alone
sonnet|a 14-line poem
iambic pentameter|ten syllables in a line with a da-DUM beat
pathetic fallacy|weather that mirrors the mood
allegory|a story with a hidden moral or political meaning
satire|using humour to criticise society
motif|a repeated element in a work
hamartia|a hero's tragic flaw
catharsis|emotional release felt by the audience
stream of consciousness|writing that follows a character's flowing thoughts
dramatic irony|the audience knows more than the characters
ode|a poem written in praise of something
elegy|a poem of mourning
ballad|a poem that tells a story, often sung
epic|a long poem about a hero's adventures
blank verse|unrhymed iambic pentameter
free verse|poetry with no regular rhyme or rhythm
enjambment|a sentence running over the end of a line
caesura|a pause in the middle of a line
tragedy|a serious drama ending in disaster
comedy|a play with a happy ending
bildungsroman|a story of a character growing up
gothic|fiction with dark, mysterious settings`
  ] },
  urdulit: { title: "Urdu Literature", icon: "✒️", tiers: [
`ghazal|a poem of couplets sharing rhyme and refrain
nazm|a poem on a single theme
sher|a couplet of two lines
shayar|a poet
adab|literature
afsana|a short story
novel|a long prose story
mazmoon|an essay
dastan|a long traditional tale
marsiya|an elegy about the martyrs of Karbala
rubai|a four-line poem
qasida|a poem in praise
takhallus|a poet's pen name
matla|the opening couplet of a ghazal
maqta|the closing couplet of a ghazal
radif|the repeated word or phrase after the rhyme
qafiya|the rhyme in a ghazal
masnavi|a long narrative poem in rhyming couplets
inshaiya|a light, personal essay
safarnama|a travel account
khaka|a pen sketch of a person
khud-nawisht|an autobiography
tanz|satire
mizah|humour`,
`Allama Iqbal|Bang-e-Dra
Mirza Ghalib|Diwan-e-Ghalib
Mir Taqi Mir|Khuda-e-Sukhan
Faiz Ahmed Faiz|Naqsh-e-Faryadi
Mirza Hadi Ruswa|Umrao Jan Ada
Saadat Hasan Manto|Toba Tek Singh
Altaf Hussain Hali|Muqaddama-e-Sher-o-Shayari
Deputy Nazir Ahmad|Mirat-ul-Uroos
Qurratulain Hyder|Aag Ka Darya
Ibn-e-Insha|Urdu Ki Aakhri Kitab
Mushtaq Ahmed Yusufi|Aab-e-Gum
Parveen Shakir|Khushbu
Hafeez Jalandhri|Pakistan's national anthem
Josh Malihabadi|Shair-e-Inquilab
Nazir Akbarabadi|Aadmi Nama
Rajinder Singh Bedi|Ek Chadar Maili Si
Patras Bukhari|Patras Ke Mazameen
Sir Syed Ahmad Khan|Asar-us-Sanadid
Daagh Dehlvi|Gulzar-e-Daagh
Shair-e-Mashriq|title given to Allama Iqbal
Shikwa|Iqbal's poem of complaint to Allah
Jawab-e-Shikwa|Iqbal's reply to Shikwa
Bal-e-Jibril|Iqbal's 1935 collection in Urdu
Zarb-e-Kalim|Iqbal's 1936 collection in Urdu`,
`Musaddas-e-Hali|Hali's long poem on the rise and fall of Muslims
Asrar-e-Khudi|Iqbal's Persian poem on selfhood
Rumuz-e-Bekhudi|Iqbal's Persian poem on the individual and society
Payam-e-Mashriq|Iqbal's Persian reply to Goethe
Javid Nama|Iqbal's Persian epic of a journey through the heavens
Armaghan-e-Hijaz|Iqbal's collection published after his death
Tarana-e-Hind|Iqbal's poem beginning with Saare Jahan Se Achha
Dast-e-Saba|Faiz's collection written in prison
Zindan Nama|Faiz's prison poems
Gulzar-e-Naseem|a famous masnavi by Daya Shankar Naseem
Fasana-e-Azad|Ratan Nath Sarshar's novel
Bagh-o-Bahar|Mir Amman's story collection
Fort William College|school that promoted simple Urdu prose
Dabistan-e-Lucknow|school of poetry known for ornate style
Dabistan-e-Delhi|school of poetry known for simplicity and feeling
Progressive Writers' Movement|1936 movement for socially aware writing
Halqa-e-Arbab-e-Zauq|literary circle founded in Lahore in 1939
Adab-e-Latif|a leading Urdu literary magazine from Lahore
Ghalib's letters|a model of simple, conversational Urdu prose
Aab-e-Hayat|Muhammad Husain Azad's book on poets
Mirza Rafi Sauda|Delhi poet famous for his qasidas and satire`
  ] },
  wh: { title: "World History", icon: "🏛️", tiers: [
`Pyramids|tombs built for ancient Egyptian pharaohs
Julius Caesar|Roman leader killed in 44 BC
Cleopatra|last active ruler of Ptolemaic Egypt
Alexander the Great|Macedonian king who built a huge empire
Great Wall|ancient defensive wall in China
Colosseum|Roman arena for gladiator fights
Christopher Columbus|sailed across the Atlantic in 1492
Marco Polo|Venetian merchant who travelled to China
Vasco da Gama|found the sea route from Europe to India
Napoleon|French emperor defeated at Waterloo
Abraham Lincoln|US president during the Civil War
Mahatma Gandhi|led India's non-violent freedom struggle
Nelson Mandela|first black president of South Africa
Queen Victoria|British monarch from 1837 to 1901
Genghis Khan|founder of the Mongol Empire
Leonardo da Vinci|painted the Mona Lisa
Isaac Newton|scientist who explained gravity
Wright brothers|made the first powered aeroplane flight
Neil Armstrong|first person to walk on the Moon
Titanic|ship that sank in 1912
Stone Age|early period when tools were made of stone
pharaoh|king of ancient Egypt
gladiator|a fighter in Roman arenas
castle|a fortified home of a medieval lord`,
`Renaissance|rebirth of art and learning in Europe
Industrial Revolution|shift from hand work to machines and factories
French Revolution|1789 uprising against the monarchy in France
World War I|global war from 1914 to 1918
World War II|global war from 1939 to 1945
Cold War|rivalry between the USA and the Soviet Union
Magna Carta|1215 charter that limited the English king
Ottoman Empire|empire ruled from Istanbul for about 600 years
Mughal Empire|South Asian empire founded by Babur in 1526
Silk Road|trade routes linking China with the West
Berlin Wall|wall that divided a city until 1989
Black Death|plague that killed millions in the 1300s
Crusades|medieval wars over control of Jerusalem
Reformation|16th-century split in the Church in Europe
Treaty of Versailles|1919 treaty that ended World War I with Germany
United Nations|organisation founded in 1945 to keep peace
American Revolution|colonists' fight for independence from Britain
Apartheid|South Africa's system of racial separation
Partition of India|1947 division into India and Pakistan
Fall of Constantinople|1453 Ottoman capture of the Byzantine capital
Great Depression|world economic crisis of the 1930s
Holocaust|Nazi murder of six million Jews
Roman Empire|ancient empire centred on Rome
Mesopotamia|land between the Tigris and Euphrates`,
`Treaty of Westphalia|1648 treaty that ended the Thirty Years' War
Congress of Vienna|1814–15 meeting that redrew Europe after Napoleon
Bolshevik Revolution|1917 revolution that brought Lenin to power
Meiji Restoration|1868 change that modernised Japan
Opium Wars|conflicts between Britain and China in the 1800s
Scramble for Africa|European colonisation of Africa in the late 1800s
Spanish Armada|Spanish fleet defeated by England in 1588
Battle of Hastings|1066 Norman victory in England
Battle of Plassey|1757 British victory in Bengal
Battle of Panipat (1526)|Babur's victory over Ibrahim Lodi
War of 1857|uprising against the East India Company
Glorious Revolution|1688 change of monarchs in England
Marshall Plan|US aid programme to rebuild Europe after World War II
Cuban Missile Crisis|1962 standoff over Soviet missiles in Cuba
Treaty of Tordesillas|1494 Spain–Portugal division of newly found lands
Reign of Terror|violent period of the French Revolution
Enlightenment|18th-century movement that valued reason
Suez Crisis|1956 conflict over the Suez Canal
Fall of Baghdad|1258 Mongol destruction of the Abbasid capital
Protestant Reformation|movement begun by Martin Luther in 1517
Yalta Conference|1945 Allied meeting about post-war Europe
League of Nations|post-World War I body that failed to prevent war
Truman Doctrine|US pledge to support nations resisting communism
Bretton Woods|1944 conference that shaped the post-war money system`
  ] }
};

module.exports = { SUBJECTS };
