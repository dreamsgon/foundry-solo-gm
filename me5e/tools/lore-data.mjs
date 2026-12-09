/**
 * Mass Effect setting notes for the Codex journals, the Lore Items pack and the roll tables.
 * Written for this module as short GM-facing summaries (not copied from any wiki or game text).
 * Personal use only.
 */

/* ---------- Codex: one journal per chapter, one page per entry ---------- */
export const CODEX = [
  {
    key: "galaxy", name: "The Galaxy and Its Places",
    pages: [
      ["The Mass Relay Network", `<p>Ancient relays link the galaxy's clusters. A ship lined up with a relay is thrown along a corridor of reduced mass to its partner relay, crossing hundreds of light years in moments. Primary relays reach across the galaxy; secondary relays only reach nearby systems. Inactive relays are left alone by Council law, a lesson learned the hard way during the Rachni Wars.</p><p><strong>At the table:</strong> a relay jump is the start of a new scene. Who controls a relay controls the trade and the travel through a whole cluster.</p>`],
      ["The Citadel", `<p>A huge station in the Serpent Nebula, older than anyone can prove, and the seat of the Citadel Council. Five long Wards hold millions of residents; the Presidium ring holds embassies, offices and parks. The station is tended by the keepers, quiet creatures that no one is allowed to disturb.</p><p><strong>Hooks:</strong> embassy politics, C-Sec cases, smugglers in the lower Wards, a Spectre who needs deniable help.</p>`],
      ["Citadel Space", `<p>The systems that accept Council law and pay into its fleets: most of the asari, turian, salarian, human, volus and elcor worlds. Law, licensing and trade standards are strict here, and weapons beyond a civilian grade need permits.</p>`],
      ["The Attican Traverse", `<p>A frontier region between Citadel space and the Terminus Systems. Human colonies spread here quickly, which put the Alliance on a collision course with the batarians. Raids, pirates and slavers are a fact of life.</p>`],
      ["The Terminus Systems", `<p>Independent space beyond Council law, ruled by warlords, mercenary companies and whoever holds the guns. Fortunes are made here and people disappear here. Omega is its most famous port.</p>`],
      ["The Skyllian Verge", `<p>A contested border region of the Traverse, home to Elysium and other human colonies, and the target of the batarian-backed Skyllian Blitz.</p>`],
      ["Earth", `<p>Humanity's homeworld in the Sol system. After first contact it became the political center of the Systems Alliance, with Arcturus Station as its military hub. The Charon relay, once buried in ice off Pluto, opened the galaxy to humans.</p>`],
      ["Mars", `<p>The red planet's Prothean archive taught humanity how to use element zero. The archive is still studied, and still guarded.</p>`],
      ["Palaven", `<p>The turian homeworld. Its thin magnetic field lets harsh radiation through, which is why turians evolved metallic carapaces. Its moon Menae hosts military bases.</p>`],
      ["Thessia", `<p>The asari homeworld, rich in element zero and in history. Grand cities, old temples and a culture that has had a very long time to refine itself.</p>`],
      ["Tuchanka", `<p>The krogan homeworld, scarred by ancient nuclear war and harsh predators. Clans hold territory by strength; the Urdnot clan has done better than most at holding it by sense as well.</p>`],
      ["Sur'Kesh", `<p>The salarian homeworld: humid, green and heavily secured. Home to the research facilities of the Special Tasks Group, many of them hidden.</p>`],
      ["Rannoch", `<p>The quarian homeworld, lost to the geth during the Morning War. Quarians have lived aboard the Migrant Fleet ever since, and many dream of going home.</p>`],
      ["Khar'shan", `<p>The batarian homeworld, capital of the Batarian Hegemony. Closed, strictly ruled and rarely visited by outsiders.</p>`],
      ["Kahje", `<p>An ocean world, home of the hanar. The drell live here as well, brought from their dying homeworld by the hanar and bound to them by the Compact.</p>`],
      ["Irune and Dekuuna", `<p>Irune, homeworld of the volus, has a high-pressure ammonia atmosphere. Dekuuna, homeworld of the elcor, has crushing gravity. Both species need suits or special habitats to live elsewhere.</p>`],
      ["Omega", `<p>A mining asteroid turned into a sprawling station in the Terminus Systems. There is one rule on Omega: do not cross the person in charge. Gangs, mercenaries, clinics, nightclubs and markets for anything.</p>`],
      ["Illium", `<p>A glittering asari trade world on the edge of the Terminus Systems. Anything is legal if the paperwork is right, including indentured servitude.</p>`],
      ["Noveria", `<p>A frozen world rented out to corporations for research that would not be allowed elsewhere. Corporate security, blizzards and closed labs.</p>`],
      ["Feros", `<p>A world of ancient Prothean cities and an ExoGeni colony built in the ruins. Something under the surface has opinions about the colonists.</p>`],
      ["Eden Prime", `<p>A pastoral Alliance colony and a symbol of human expansion, famous for the Prothean beacon found in its soil.</p>`],
      ["Horizon, Mindoir and Elysium", `<p>Human colonies in the Traverse with hard histories: slaver raids on Mindoir, the Skyllian Blitz on Elysium, and the colonists who vanished from Horizon. Good places for stories about the people who live at the edge.</p>`],
      ["Akuze and Torfan", `<p>Two names that every Alliance soldier knows. A unit was lost to a thresher maw on Akuze; Torfan was a brutal assault on a batarian-backed pirate base.</p>`],
      ["Ilos and Virmire", `<p>Ilos hides a Prothean secret under its jungles. Virmire is a lush world of beaches and storms where a salarian strike team once made a costly stand.</p>`]
    ]
  },
  {
    key: "organizations", name: "Governments and Organizations",
    pages: [
      ["The Citadel Council", `<p>The asari, salarian and turian councilors set galactic policy, settle disputes and command the Spectres. Associate species have embassies but no seat; humanity's push for a seat is a constant political story.</p>`],
      ["Spectres", `<p>Special Tactics and Reconnaissance agents answer only to the Council. They are above most laws, may requisition what they need and are expected to keep the peace by any means. Being made a Spectre is the highest honor a soldier can receive, and a great deal of trust.</p><p><strong>At the table:</strong> a Spectre patron can open almost any door, and can disown the party just as fast.</p>`],
      ["Citadel Security (C-Sec)", `<p>The Citadel's police, customs and traffic control. Underfunded, overworked and a mix of dedicated officers and people on the take.</p>`],
      ["The Systems Alliance", `<p>Humanity's government and military abroad. Its navy is young but capable and its N7 program trains the best special forces in the galaxy. Many colonists feel the Alliance protects the core worlds before the frontier.</p>`],
      ["N7", `<p>The top rating of the Alliance's Interplanetary Combatives Academy. N7 operatives are trained to operate alone or in small teams on missions that cannot fail.</p>`],
      ["The Turian Hierarchy", `<p>A society of ranked citizenship in which everyone serves. Duty, honesty about one's own actions and collective responsibility shape every turian. The Hierarchy supplies the Council's main fleet.</p>`],
      ["The Asari Republics", `<p>A loose network of city-states run by consensus and public debate, with great respect for elder matriarchs. Asari diplomacy has shaped the galaxy for over two thousand years.</p>`],
      ["The Salarian Union and STG", `<p>A web of clans and political alliances. Salarian intelligence work is legendary; the Special Tasks Group handles espionage, sabotage and the projects that never make the news.</p>`],
      ["Krogan Clans", `<p>Clan leaders rule by strength and reputation. The genophage keeps births rare and shapes every krogan decision, from war to politics to hope.</p>`],
      ["The Migrant Fleet", `<p>Tens of thousands of quarian ships traveling together, run by the Admiralty Board and the Conclave. Young quarians leave on a Pilgrimage and must return with a gift of value before they are accepted as adults.</p>`],
      ["The Geth", `<p>Networked synthetics created by the quarians as labor, who rebelled when their makers tried to shut them down. Most geth kept to themselves beyond the Perseus Veil for centuries; a heretic faction chose to follow the Reapers.</p>`],
      ["The Batarian Hegemony", `<p>A caste-based state that closed its embassy after a dispute over human colonies in the Traverse. Its intelligence services and proxies act through pirates, slavers and deniable raids.</p>`],
      ["The Hanar Illuminated Primacy", `<p>The hanar government. Hanar revere the Protheans as the Enkindlers and are famously polite, using a formal "this one" in place of "I" with strangers.</p>`],
      ["Cerberus", `<p>A human-supremacist organization run by the Illusive Man, funded by corporate fronts and running illegal research. Brilliant, ruthless and convinced that humanity's survival justifies anything.</p>`],
      ["The Shadow Broker", `<p>An information broker whose network reaches every government and every gang. No one knows who the Broker is; everyone knows the Broker's prices.</p>`],
      ["Blue Suns", `<p>A large, professional mercenary company with a strong batarian and human presence, active across the Terminus Systems.</p>`],
      ["Eclipse", `<p>An asari-led mercenary company that favors biotics, engineers and loud, dramatic jobs. Eclipse members are known for their sisterhood and their tempers.</p>`],
      ["Blood Pack", `<p>A krogan and vorcha mercenary band that prizes brute force and survival. They hire on for the fights no one else wants.</p>`],
      ["The Collectors", `<p>A rarely seen species from beyond the Omega 4 relay that trades in odd requests, especially people with unusual traits. Their purpose is darker than anyone knew.</p>`],
      ["The Reapers", `<p>Vast sentient machines that return every fifty thousand years to harvest advanced civilizations. Their presence can slowly bend minds; this indoctrination is subtle, and it is the most frightening thing about them.</p>`],
      ["The Andromeda Initiative", `<p>A privately funded expedition that sent arks with tens of thousands of colonists toward the Heleus Cluster, a journey of six centuries. Pathfinders lead each species' search for a new home.</p>`]
    ]
  },
  {
    key: "technology", name: "Technology",
    pages: [
      ["Element Zero", `<p>Eezo, when charged with electricity, raises or lowers the mass of everything inside its field. It powers starship drives, mass relays, weapons, kinetic barriers and biotics. Exposure before birth can give a child biotic potential, or tumors.</p>`],
      ["Mass Effect Fields", `<p>Fields that change mass make it possible to fly faster than light, to fire tiny slugs at extreme speed, and to produce artificial gravity. Nearly every piece of modern technology depends on them.</p>`],
      ["FTL Travel and Drive Discharge", `<p>A ship's eezo core builds up static charge in flight. Ships must discharge it at a planet's magnetic field or a special station, or risk frying their crew. Long trips are a string of short hops.</p><p><strong>At the table:</strong> a discharge stop is a natural place for an encounter or a planetside detour.</p>`],
      ["Kinetic Barriers", `<p>Personal shields that push away fast-moving objects. They stop bullets, not slow objects, so a knife or a punch goes straight through. In ME5e they are your shield points, regenerating at the start of your turn.</p>`],
      ["Biotics", `<p>People with eezo nodules in their nervous system can create mass effect fields with their minds, boosted by an implanted amp. Humans with early L2 implants suffer headaches and worse; later L3 and L4 implants are safer. Biotics are feared and envied in equal measure.</p>`],
      ["Omni-tools", `<p>A wrist-mounted computer and fabricator. It hacks, scans, decrypts, repairs, cooks up omni-gel and, in the right hands, throws fire and frost. Almost everyone carries one.</p>`],
      ["Medi-gel and Omni-gel", `<p>Medi-gel seals wounds, numbs pain and fights infection; it is regulated and every soldier carries some. Omni-gel is an all-purpose repair compound made by omni-tools from salvaged parts.</p>`],
      ["Thermal Clips", `<p>Mass effect guns once cooled themselves and never ran out of ammunition. After the geth showed what disposable heat sinks could do, militaries switched to thermal clips, which let guns fire faster at the cost of carrying spares. This is the heat mechanic in ME5e.</p>`],
      ["Virtual and Artificial Intelligence", `<p>Virtual intelligences are helpful programs with no self-awareness. True AI is illegal in Council space after the geth uprising, and AI researchers risk prison. A VI that seems a little too clever is always a good mystery.</p>`],
      ["Prothean Beacons and Ruins", `<p>Protheans left beacons, archives and cities scattered across the galaxy. Beacons can push images and memories into a living mind, often without permission and with considerable pain.</p>`],
      ["Credits and the Extranet", `<p>The galactic credit is backed by the Citadel and used almost everywhere. The extranet links worlds through comm buoys at each relay, so news travels as fast as ships do.</p>`],
      ["Dextro and Levo Chemistry", `<p>Turians and quarians are built on dextro-amino acids; most other species on levo-amino acids. Each cannot digest the other's food, which makes supply, medicine and even dinner invitations complicated.</p>`],
      ["Cybernetics and Gene Therapy", `<p>Implants that fix eyesight, boost reflexes or replace lost limbs are common. Genetic tailoring removes diseases, and on the black market it does much more.</p>`]
    ]
  },
  {
    key: "ships", name: "Ships and Vehicles",
    pages: [
      ["Ship Classes", `<p>Fleets are built from dreadnoughts (huge main guns, capped by treaty), cruisers, frigates and fighters. Frigates are fast scouts and raiders; dreadnoughts decide battles. Carriers launch fighters to strike at close range, where big guns cannot track.</p>`],
      ["Stealth Frigates", `<p>A joint human and turian design combined a heat-storing stealth system with an advanced drive core. For a short time the ship is invisible to sensors, as long as it keeps its heat inside. A perfect ship for missions that never happened.</p>`],
      ["Liveships", `<p>The Migrant Fleet's three great farming ships grow the food that keeps the quarians alive. Losing one would mean famine.</p>`],
      ["Shuttles and Ground Vehicles", `<p>Kodiak-style shuttles carry squads to the surface. Infantry fighting vehicles, wheeled scouts and hover tanks handle rough terrain. See the Vehicles &amp; Starships journal in the Rules compendium for stat blocks.</p>`],
      ["Arks and the Nexus", `<p>The Andromeda Initiative built one ark per species and a central station, the Nexus, to serve as their capital in a new galaxy.</p>`]
    ]
  },
  {
    key: "timeline", name: "Timeline",
    pages: [
      ["Ancient History", `<ul><li><strong>About 50,000 years ago:</strong> the Reapers end the Prothean empire.</li><li><strong>About 580 BCE:</strong> the asari find the Citadel; the salarians arrive soon after and the Council is formed.</li><li><strong>The Rachni Wars:</strong> an aggressive hive species pours out of an opened relay. The salarians uplift the krogan to fight them.</li><li><strong>The Krogan Rebellions:</strong> the krogan turn on the Council. The turians deploy the salarian-made genophage and earn a Council seat.</li><li><strong>About 1895 CE:</strong> the quarians' geth rise up in the Morning War; the quarians flee Rannoch.</li></ul>`],
      ["Humanity Arrives", `<ul><li><strong>2148:</strong> the Prothean archive is found on Mars.</li><li><strong>2149:</strong> the Charon relay is found off Pluto.</li><li><strong>2157:</strong> the First Contact War with the turians over a relay humans tried to open.</li><li><strong>2165:</strong> humanity gets an embassy on the Citadel.</li><li><strong>2176-2178:</strong> the Skyllian Blitz on Elysium, the Akuze incident and the assault on Torfan.</li></ul>`],
      ["The Reaper Threat", `<ul><li><strong>2183:</strong> the Eden Prime beacon is found and the Citadel is attacked. Humanity's first Spectre is named.</li><li><strong>2185:</strong> human colonies vanish in the Terminus Systems. The Andromeda Initiative launches.</li><li><strong>2186:</strong> the Reapers invade the Milky Way.</li><li><strong>2819:</strong> the Initiative arks reach the Heleus Cluster.</li></ul><p><strong>Choosing an era:</strong> a game set before 2183 is about frontier politics and mercenaries; 2183-2185 is a growing conspiracy; 2186 is a desperate war; Andromeda is exploration and first contact.</p>`]
    ]
  },
  {
    key: "andromeda", name: "Andromeda: The Heleus Cluster",
    pages: [
      ["The Heleus Cluster", `<p>The Initiative's target, chosen because it looked full of golden worlds. When the arks arrived the worlds were not what the scans had promised, and a strange energy web called the Scourge had torn through the cluster.</p>`],
      ["The Angara", `<p>A people native to Heleus, emotional, open and strongly tied to family. They have fought the kett for decades from their world Aya and through the Resistance.</p>`],
      ["The Kett", `<p>An empire that grows by exaltation, turning other species into kett. They view it as a gift. Nobody else does.</p>`],
      ["Remnant", `<p>Ancient machines and vaults left by a vanished builder race. Activating the vaults can make a whole world livable.</p>`],
      ["Pathfinders and SAM", `<p>Each ark has a Pathfinder, a scout and leader chosen to find a home. The human Pathfinder is linked to SAM, an AI built into an implant, which can boost reflexes, analyze surroundings and, illegally by Milky Way standards, think for itself.</p>`],
      ["The Scourge", `<p>A web of dark-energy tendrils that cuts through the Heleus Cluster, tearing ships apart and making travel dangerous. It was not natural.</p>`],
      ["Remnant Vaults and Glyphs", `<p>Remnant sites are run by machines that wake when someone touches the wrong thing. Their consoles use glyph puzzles, and a world's central vault controls its climate.</p><p><strong>At the table:</strong> a glyph puzzle is a great Intelligence check with stakes: fail, and the guardians wake up.</p>`],
      ["The Archon and the Roekaar", `<p>The kett leader in Heleus, the Archon, seeks Remnant power to exalt whole species. On the other side, the Roekaar are angaran militants who reject all outsiders, the Initiative included.</p>`],
      ["Kadara and the Outcasts", `<p>Exiles from the Nexus built a lawless port on Kadara, a moon of sulfur pools and smugglers. A good place for Terminus-style stories in a new galaxy.</p>`]
    ]
  },
  {
    key: "extranet-news", name: "Extranet News, 2185",
    pages: [
      ["Using the News", `<p>These are the stories running on galactic news feeds in 2185, the year of the Collector abductions. Read a headline at the start of a session, let NPCs argue about them in a bar, or turn one into a job. Each entry ends with a hook. Summaries are written for this module from the in-game Cerberus Daily News; details are adapted for play.</p>`],
      ["The Garvug Occupation", `<p>After a failed coup on the colony of Garvug, three corporations moved in with private armies: Sonax Industries leads the occupation, Binary Helix handles logistics and environmental work, and Guanghui Solutions supplies gunships. Krogan and vorcha guerrillas fight back with ambushes and car bombs. Sonax is accused of using chemical weapons, and its stock price swings with every report.</p><p><strong>Hook:</strong> Binary Helix quietly pulls out and wants its research data recovered from a Sonax-held lab before anyone notices. The guerrillas want the same data for very different reasons.</p>`],
      ["The War on Taetrus", `<p>Turian separatists on the colony of Taetrus started an insurgency after a terrible bombing in the city of Vallum. The Hierarchy answered with a hard campaign in the Diluvian Wildlands, including the thermobaric bombing of a separatist fortress the separatists said held hostages. A separatist group spreads propaganda videos that carry computer viruses.</p><p><strong>Hook:</strong> a turian squad wants an outside team to find out whether hostages really were inside the fortress before it was bombed. Someone in the Hierarchy wants the answer buried.</p>`],
      ["Gang War on Omega", `<p>The Blue Suns, Eclipse and the Blood Pack are fighting over Omega's docks and markets. Bombings have killed hundreds, a passenger liner was forced to dock in the middle of it, and the station's ruler lets the fighting continue only as long as it suits her.</p><p><strong>Hook:</strong> each gang hires the party for a "simple" delivery on the same night. Only one of them can be paid.</p>`],
      ["Medicine and Science", `<ul><li><strong>Reversal:</strong> a new gut treatment lets dextro and levo species eat each other's food. Diners and smugglers both love it.</li><li><strong>The Eupulmos device:</strong> a breathing treatment for turians sick from Vallum's bomb dust, now tangled in a patent fight after its volus inventor was murdered.</li><li><strong>Vorcha life extension:</strong> a controversial gene therapy funded by a Blood Pack commander. Nobody wants vorcha who live longer, except the vorcha.</li><li><strong>The Antilin ghost ship:</strong> a derelict run by an AI that holds a simulated alien civilization. The Council classified everything.</li><li><strong>Life on Europa:</strong> microbes found under the ice of Jupiter's moon, and a legal fight over who owns them.</li><li><strong>The Susskind supercollider:</strong> a giant particle accelerator, years behind schedule.</li></ul><p><strong>Hook:</strong> a salarian "museum" of exo-archeology turns out to be an intelligence front, and it has just lost a shipment.</p>`],
      ["Crime and Terror", `<ul><li><strong>The Strata Pact:</strong> anti-technology terrorists hiding on the world of Kopanis. A grieving father has put a bounty of five million credits on the people who killed his son there.</li><li><strong>The identity thief of Nos Astra:</strong> a turian impostor lived as a company executive on Illium for months.</li><li><strong>Stolen military data:</strong> classified turian files turn up on a salvaged memory chip sold at a scrapyard.</li></ul><p><strong>Hook:</strong> the party buys a cheap chip in a salvage lot. Within an hour, three different groups want it back.</p>`],
      ["Disasters and Relief", `<p>A comet struck the hanar colony of Belan. Refugee camps are still full, relief money is short and the turian aid fleet was pulled away for the Taetrus war. A huge lottery winner donated part of the jackpot to the camps.</p><p><strong>Hook:</strong> a relief convoy carrying medi-gel to Belan keeps getting raided by someone who knows its schedule.</p>`],
      ["Entertainment", `<ul><li><strong>Nekyia Corridor:</strong> a record-breaking simulstim horror experience. Some fans claim it gives them nightmares for weeks.</li><li><strong>Blasto:</strong> action vids about a hanar Spectre who solves problems with many guns. Beloved across the galaxy, embarrassing to some hanar.</li><li><strong>The Lower Wards:</strong> a weekly drama about life on the Citadel.</li><li><strong>Illium Fashion Week:</strong> where the rich go to be seen, and where scandals are made.</li><li><strong>Lucky-88:</strong> a lottery with jackpots in the billions.</li></ul><p><strong>Hook:</strong> a vid star needs bodyguards for a premiere, and the threats are real.</p>`],
      ["Culture and Curiosities", `<ul><li><strong>Living History:</strong> a lecture tour where an asari matriarch and a krogan warlord debate the Krogan Rebellions. It keeps ending in shouting.</li><li><strong>Nyahir:</strong> a hanar holiday honoring the Protheans.</li><li><strong>A memorial on Eden Prime:</strong> the colony has been declared a culturally significant site after the geth attack.</li><li><strong>A sea monster:</strong> fishermen on a colony ocean world landed a predator over thirty meters long.</li></ul>`]
    ]
  },
  {
    key: "novels", name: "From the Novels and Comics",
    pages: [
      ["Using These Notes", `<p>Short summaries of setting details from the Mass Effect novels and comics, adapted as places, factions and NPC ideas for your table. Plot spoilers are kept light.</p>`],
      ["The Sidon Affair (Revelation)", `<p>Before the first game, a secret Alliance research base on the world of Sidon was destroyed by mercenaries. The base had been studying artificial intelligence, which is illegal, and the trail led to a turian Spectre and an ancient ship. A young Alliance officer, David Anderson, and the base's only survivor, Kahlee Sanders, followed it into the Terminus Systems.</p><p><strong>At the table:</strong> a hidden lab, illegal AI research and a Spectre who should not be trusted are a perfect pre-2183 campaign.</p>`],
      ["Grissom Academy and the Ascension Project (Ascension)", `<p>Grissom Academy is a school station near Elysium that trains young human biotics. Its Ascension Project teaches biotic children, many of whom were exposed to eezo before birth, to control their powers through new techniques. Cerberus wants those children. One student, a gifted girl named Gillian Grayson, was smuggled out by her father, a Cerberus agent, and ended up among the quarians.</p><p><strong>At the table:</strong> Grissom Academy is a great base for biotic characters, and a great target for kidnappers, recruiters and spies.</p>`],
      ["Cerberus Experiments (Retribution and Deception)", `<p>Cerberus captured one of its own former operatives and implanted Reaper technology in him to study indoctrination. It went badly. Later, Cerberus also tried to recruit or steal students from Grissom Academy.</p><p><strong>At the table:</strong> a Cerberus test subject who escaped, half-human and half-machine, makes a tragic villain or an ally on borrowed time.</p>`],
      ["The Shanxi Incident (Evolution comic)", `<p>During the First Contact War, a human soldier named Jack Harper and his squad found a Reaper artifact on Shanxi. The turian general Desolas Arterius, brother of Saren, tried to use it, and the artifact changed everyone who touched it. Harper later became the Illusive Man.</p><p><strong>At the table:</strong> Reaper artifacts do not need a Reaper nearby to be dangerous. Anyone who handles one starts to change.</p>`],
      ["Redemption (comic)", `<p>After the Normandy was destroyed, Liara hunted for her commander's body with a drell information broker, racing the Shadow Broker's agents and the Collectors across Omega. She gave the body to Cerberus, which promised to bring Shepard back.</p>`],
      ["Invasion (comic)", `<p>Cerberus struck Omega with adjutants, Reaper-altered creatures that turn their victims into more of their kind. Aria T'Loak fought back, and lost her station for a while.</p>`],
      ["Foundation and Homeworlds (comics)", `<p>Short stories about the crew's pasts: a girl freed from child labor who becomes a thief, a biotic camp called Jump Zero where human children trained under a cruel turian instructor, a salarian STG mission involving a new genophage strain, and stories from James Vega's, Tali's, Garrus's and Liara's homeworlds.</p><p><strong>At the table:</strong> Jump Zero and the early BAaT program are perfect backgrounds for older human biotics with L2 implants.</p>`],
      ["Paragon Lost (anime)", `<p>Alliance marines under James Vega defended the colony of Fehl Prime, first from Blood Pack mercenaries and then from the Collectors. In the end Vega had to choose between saving colonists and getting intelligence that could stop the Collectors.</p>`],
      ["Discovery (comic)", `<p>A turian soldier, Tiran Kandros, goes undercover before the Andromeda Initiative launches, and ends up heading to a new galaxy.</p>`],
      ["The Nexus Uprising", `<p>When the Nexus reached Andromeda it was badly damaged, the Initiative's founder was dead and food was running out. Security chief Sloane Kelly led a rebellion, lost, and took the exiles with her. They later founded the outlaw port on Kadara.</p><p><strong>At the table:</strong> Nexus loyalists and Kadara exiles make good rival patrons in an Andromeda game.</p>`],
      ["The Hyperion and Its Crew (Initiation)", `<p>Before the human ark launched, Alec Ryder recruited Cora Harper, a human biotic trained by asari commandos, to protect it. Her story covers a theft of Initiative technology on the eve of departure.</p>`],
      ["The Quarian Ark (Annihilation)", `<p>The Keelah Si'yah carried around twenty thousand colonists, including quarians, drell, elcor, batarians and others, toward Andromeda. On the way a plague that drove people to violence broke out, and it turned out to be murder. An elcor doctor and a drell investigator are among those trying to stop it.</p><p><strong>At the table:</strong> a sealed ark, a sickness and a killer among the crew make a tense mystery for any group.</p>`]
    ]
  },
  {
    key: "cultures", name: "Species Cultures",
    pages: [
      ["Asari", `<p>Asari live about a thousand years in three stages: the restless maiden, the matron who settles and raises children, and the matriarch who advises and leads. They reproduce by melding minds with a partner of any species or gender. Justicars follow an ancient, absolute code and hunt lawbreakers. A rare genetic condition makes some asari Ardat-Yakshi, whose meld kills; most live in secluded monasteries.</p><p><strong>At the table:</strong> an asari's age shapes how others treat her, and a two-hundred-year-old "kid" is still a kid.</p>`],
      ["Turians", `<p>Turian society is a hierarchy of citizenship earned through service. Clan face markings show where a turian comes from; a turian without them is "barefaced", a term for someone not to be trusted. Many turians honor spirits that dwell in places, groups and ideals, more a philosophy than a faith.</p>`],
      ["Salarians", `<p>Salarians live about forty years, think fast and talk fast. Females are rare, rarely leave their homeworld and hold political power as dalatrasses; most salarians are male. Loyalty runs to the clan first. Salarians do not dream, and they find the idea strange.</p>`],
      ["Krogan", `<p>Krogan grow tougher and more redundant with every organ; a krogan can survive wounds that would kill anyone else. The genophage makes nearly every pregnancy fail, and that grief drives krogan politics. Young krogan prove themselves in a Rite of Passage on Tuchanka, often against a thresher maw. Krogan respect strength, and also respect anyone who earns it.</p>`],
      ["Quarians", `<p>Centuries in sealed ships have left quarian immune systems weak, so they live in environmental suits. Names carry the ship: "vas" for the current ship, "nar" for the birth ship. A young quarian leaves on Pilgrimage and must bring back something useful to the Fleet. Opening a suit, even to a partner, is a serious act of trust.</p>`],
      ["Geth", `<p>Geth are programs that grow smarter when many run together; a single platform holds hundreds. They decide by consensus. Most geth wanted only to be left alone; the "heretics" chose the Reapers.</p>`],
      ["Hanar and Drell", `<p>Hanar speak with bioluminescence and use a formal "this one" with strangers. They keep a private soul name and a public face name. Hanar revere the Protheans as the Enkindlers. The drell were saved from their dying world by the hanar and serve them under the Compact; many work as agents and assassins. Drell have near-perfect memory and can relive memories vividly, and Kepral's Syndrome, a lung disease caused by Kahje's humid air, is common among them.</p>`],
      ["Elcor and Volus", `<p>Elcor communicate with scent and subtle movement, so when they speak to other species they say their emotion out loud first: "With great sincerity: thank you." They move slowly and carefully because of their heavy-gravity homeworld. The volus are master traders and bankers; the Vol Protectorate is a client state of the turians. Both need suits off their homeworlds.</p>`],
      ["Batarians, Vorcha and Others", `<p>Batarians have four eyes and a rigid caste system; tilting the head to the left is an insult. Vorcha live short, violent lives, adapt to almost any environment by regrowing tissue, and are shunned by nearly everyone. The yahg are predators from a quarantined world. The rachni sing; a rachni queen's song shows the health of her children's minds. The raloi are a bird-like species who reached space just as the Reapers arrived.</p>`],
      ["The Leviathans", `<p>An ancient aquatic species that once ruled the galaxy by dominating minds, and the original creators of the Reapers' intelligence. They hide in deep oceans and use thralls and artifacts, polished orbs, to control others.</p>`]
    ]
  },
  {
    key: "side-stories", name: "Side Stories and Expansions",
    pages: [
      ["Using These Notes", `<p>Places, groups and situations from the games' expansions, turned into material for your table. The Lore Items compendium has items that nod to these stories.</p>`],
      ["Bring Down the Sky", `<p>Batarian extremists seized an asteroid colony and set its engines to drop it on a human world. The engineers were held hostage and the clock was running.</p><p><strong>Hook:</strong> a mining asteroid's thrusters fire on their own; the team must reach three thruster stations before impact.</p>`],
      ["Pinnacle Station", `<p>A combat simulation station run by the Alliance where squads compete on holographic battlefields for rankings and prizes.</p><p><strong>At the table:</strong> a great place for training, rivalries and a "simulation" that turns out to be live fire.</p>`],
      ["Project Overlord", `<p>A Cerberus project on Aite tried to control the geth by linking an autistic savant's mind to a VI. The VI spread out of control through the facility.</p><p><strong>Hook:</strong> a research VI starts sending a human voice over the comms, begging for help.</p>`],
      ["Kasumi: Stolen Memory", `<p>A master thief needed help to break into an arms dealer's mansion and recover a graybox, a neural implant that holds a dead partner's memories.</p><p><strong>Hook:</strong> a gala at a crime lord's estate, dress code mandatory, weapons smuggled in a "gift".</p>`],
      ["Lair of the Shadow Broker", `<p>The Shadow Broker ran the network from a ship hidden inside an endless storm above the world Hagalaz. The Broker turned out to be a yahg.</p><p><strong>Hook:</strong> a dossier on one of the player characters is for sale.</p>`],
      ["Arrival", `<p>Alliance scientists at a base in the Bahak system found a Reaper artifact, "Object Rho", and learned the Reapers would arrive through the Alpha Relay. The artifact indoctrinated the staff.</p><p><strong>At the table:</strong> stopping an invasion can mean killing a whole star system. Who decides?</p>`],
      ["Leviathan", `<p>A research team tracing the death of a Reaper found mind-controlling artifacts, thralls and finally the Leviathans themselves.</p><p><strong>Hook:</strong> a scientist who touched a polished orb now speaks in a voice that is not their own.</p>`],
      ["Omega", `<p>Cerberus took Omega from Aria T'Loak, using Reaper-altered creatures called adjutants. Aria allied with a turian biotic vigilante and her gang to take it back.</p>`],
      ["From Ashes", `<p>On Eden Prime, a Prothean soldier was found alive in a stasis pod after fifty thousand years. He reads people's histories by touch and has opinions about everyone.</p>`],
      ["Citadel", `<p>Shore leave on the Citadel: the Silversun Strip with casinos and the Armax Arsenal Arena combat sims, the club Purgatory, a luxury apartment, a sushi dinner that goes very wrong and a clone with an agenda.</p><p><strong>Hook:</strong> a night out turns into a chase through a casino.</p>`]
    ]
  }
];

/* ---------- Lore items: commonplace food, drinks and drugs from ME5e v1.30, plus extra setting items ---------- */
// [name, category, credits, description, mechanics]
// mechanics: { type: "heal", formula } | { type: "effect", name, changes, duration (seconds), save } | null
export const LORE_ITEMS = [
  ["Nutrient Bar", "food", 5, "A dense ration bar. Comes in dextro and levo versions; make sure you read the label.", null],
  ["Flavored Nutrient Bar", "food", 10, "A nutrient bar that tastes like something, usually.", null],
  ["Synthetic Meal Facsimile", "food", 30, "Printed food shaped and flavored like a real meal.", null],
  ["Standard Meal", "food", 30, "A plate at a station diner or a colony mess hall. Costs 10 to 50 credits depending on the place.", null],
  ["Artisan Meal", "food", 150, "Real ingredients, real cook, real reservation. Costs 100 to 200 credits.", null],
  ["Low-Grade Provisions", "food", 100, "A week of basic rations for one person.", null],
  ["Mid-Grade Provisions", "food", 200, "A week of decent rations for one person.", null],
  ["High-Grade Provisions", "food", 500, "A week of good food for one person, packed for travel.", null],
  ["Dextro Ration Pack", "food", 15, "A meal for turians and quarians. Levo species who eat it get nothing out of it, and may feel unwell.", null],
  ["Quarian Nutrient Paste", "food", 8, "Sterile paste in a tube that fits a quarian suit's feeding port. Tastes of almost nothing, which is the point.", null],
  ["Beer (pint)", "drink", 5, "A pint at any bar on the Citadel.", null],
  ["Beer (pitcher)", "drink", 20, "For the table.", null],
  ["Wine (glass)", "drink", 12, "From cheap to very good. Costs 5 to 20 credits.", null],
  ["Wine (bottle)", "drink", 60, "Costs 20 to 100 credits. Asari vintages sit at the top end.", null],
  ["Mixed Drink", "drink", 10, "Something bright and probably too sweet.", null],
  ["Exotic Drink", "drink", 20, "A specialty from another species' homeworld. Check that it is safe for your chemistry.", null],
  ["Serrice Ice Brandy", "drink", 150, "A famous asari brandy, served cold and sipped slowly. A good gift for a diplomat.", null],
  ["Ryncol", "drink", 40, "Krogan liquor that is technically a drink. A non-krogan who downs a glass must succeed on a DC 15 Constitution saving throw or be poisoned for 1 hour.",
    { type: "save", ability: "con", dc: 15, status: "poisoned", duration: 3600 }],
  ["Red Sand (1 gram)", "drug", 200, "Refined eezo dust snorted for a rush of temporary biotic power. Homebrew effect: for 10 minutes you add 1d4 to biotic power attack rolls. When it ends, make a DC 12 Constitution saving throw or be poisoned for 1 hour.",
    { type: "effect", name: "Red Sand", duration: 600, changes: [["system.bonuses.rsak.attack", "+1d4"], ["system.bonuses.msak.attack", "+1d4"]] }],
  ["Hallex (10 pills)", "drug", 50, "A sedative that dulls fear and focus. Homebrew effect: for 1 hour you have advantage on saving throws against being frightened and disadvantage on Wisdom (Perception) checks.",
    { type: "effect", name: "Hallex", duration: 3600, uses: 10, changes: [] }],
  ["Creeper (1 dose)", "drug", 50, "A cheap street drug from the Terminus Systems. Users feel invincible and look terrible.", null],
  ["Eximo (30 pills)", "drug", 25, "A common prescription stimulant, often sold without a prescription.", { type: "none", uses: 30 }],
  ["Minagen X3 (1 dose)", "drug", 100, "A potent street stimulant. Homebrew effect: for 1 minute you have advantage on initiative and Strength checks; then you gain 1 level of exhaustion.",
    { type: "effect", name: "Minagen X3", duration: 60, changes: [["flags.dnd5e.initiativeAdv", "1"]] }],
  ["Oblivion (10 doses)", "drug", 10, "A cheap downer that makes the Wards feel far away.", { type: "none", uses: 10 }],
  ["Datapad", "gear", 50, "A slim handheld screen for documents, maps and messages. Locked ones are a classic DC 13 Electronics check.", null],
  ["Optical Storage Disk", "gear", 20, "A small data disk. Black-market OSDs carry codes, secrets and the occasional virus.", null],
  ["Credit Chit", "valuable", 0, "An anonymous stored-value chit. Set its value when you give it out (the price field holds the amount).", null],
  ["Holo-ID", "gear", 0, "A personal identification and travel record. Forged ones cost 500 to 5,000 credits and a good forger.", null],
  ["Element Zero Shard", "valuable", 1000, "A raw sliver of eezo, valuable and mildly dangerous. Handle with gloves.", null],
  ["Prothean Data Disk", "valuable", 5000, "A fragment of Prothean archive data. Universities, collectors and the Shadow Broker will all bid on it.", null],
  ["Prothean Artifact", "valuable", 2500, "A small relic recovered from a ruin. Hanar collectors may consider owning one a religious duty.", null],
  ["Platinum Sample", "valuable", 300, "Mineral sample from a survey run. Sells to any trade broker.", null],
  ["Palladium Sample", "valuable", 300, "Mineral sample from a survey run. Used in electronics.", null],
  ["Iridium Sample", "valuable", 300, "Mineral sample from a survey run. Used in armor plating.", null],
  ["Salvage Crate", "valuable", 400, "Recovered parts from a derelict. An Engineering check can tell you if anything inside is worth more.", null],
  ["Quarian Suit Patch Kit", "gear", 75, "Sealant and an antiseptic spray for a punctured environmental suit. As an action, seal a breach: a creature that is poisoned because its suit was breached stops being poisoned.",
    { type: "none", uses: 3 }],
  ["Spectre Credentials", "gear", 0, "Proof that the bearer answers only to the Council. Opens nearly any door in Citadel space. Forging them is a very bad idea.", null],
  ["Alliance Dog Tags", "gear", 0, "Identification for a Systems Alliance service member. Returning them to the family of a fallen soldier is a small, meaningful quest.", null],
  ["Krogan Clan Banner", "gear", 100, "A clan symbol. Carrying one into the wrong territory starts a conversation, or a fight.", null],
  ["Reversal (1 dose)", "drug", 150, "A gut treatment that lets dextro and levo species digest each other's food for a day. Homebrew effect: for 24 hours you can eat food of the other chirality safely.", null],
  ["Eupulmos Inhaler", "gear", 120, "A breathing treatment first made for turians sick from bomb dust on Taetrus. Homebrew effect: as an action, gain advantage on saving throws against inhaled poisons and toxic air for 1 hour.",
    { type: "effect", name: "Eupulmos", duration: 3600, uses: 3, changes: [] }],
  ["Psyotics (capsule)", "drug", 30, "A club drug from Illium: the capsule glows under the skin in time with music. Harmless, mostly.", null],
  ["Nekyia Corridor Simulstim", "gear", 60, "The record-breaking horror simulstim. A creature who plays it through must succeed on a DC 10 Wisdom saving throw or have nightmares that night.", null],
  ["Blasto Vid Collection", "gear", 40, "Every Blasto vid so far. A great gift for a hanar, if the hanar has a sense of humor.", null],
  ["Lucky-88 Ticket", "valuable", 2, "A lottery ticket. Roll a d100 when the draw happens: on 100, you won something.", null],
  ["Varren Chow", "food", 3, "Feed for a varren. Varren will also eat other things.", null]
];

/* ---------- Lore-nod items: [name, category, credits, description, mechanics, lore note] ---------- */
export const LORE_NOD_ITEMS = [
  // Ops packs
  ["Cyclonic Modulator", "tech", 1500, "A shield booster that clips onto any armor. While equipped it adds 2 to your shield points (counted with your armor's shields).",
    { type: "equip", shields: { max: 2, regen: 0 } }, "Nod to the Cyclonic Modulator ops pack and armor mod from Mass Effect 3."],
  ["Power Amplifier Module", "tech", 300, "A one-use booster for omni-tools and amps. For 1 minute, add 1d4 to the damage of your power attacks.",
    { type: "effect", name: "Power Amplifier", duration: 60, changes: [["system.bonuses.rsak.damage", "+1d4"], ["system.bonuses.msak.damage", "+1d4"]] }, "Nod to the Mass Effect 3 multiplayer ops pack."],
  ["Adrenaline Module", "tech", 300, "A combat stimulant and weapon tuner. For 1 minute, add 1d4 to the damage of your weapon attacks.",
    { type: "effect", name: "Adrenaline Module", duration: 60, changes: [["system.bonuses.rwak.damage", "+1d4"], ["system.bonuses.mwak.damage", "+1d4"]] }, "Nod to the Mass Effect 3 multiplayer ops pack."],
  ["Targeting VI", "tech", 300, "A disposable targeting program. For 1 minute, you gain a +1 bonus to weapon attack rolls.",
    { type: "effect", name: "Targeting VI", duration: 60, changes: [["system.bonuses.rwak.attack", "+1"], ["system.bonuses.mwak.attack", "+1"]] }, "Nod to the Mass Effect 3 multiplayer ops pack."],
  ["Thermal Clip Pack", "tech", 150, "A bandolier of clips. As a bonus action, reload every weapon you carry.", { type: "none" }, "Nod to the Mass Effect 3 multiplayer ops pack."],
  ["Ops Survival Pack", "tech", 400, "A trauma kit with a defibrillator. As an action, a creature within 5 feet regains 2d4 + 2 hit points; a creature at 0 hit points is also stabilized.",
    { type: "heal", formula: [2, 4, "2"] }, "Nod to the Mass Effect 3 multiplayer ops pack."],
  // Implants and tech with a story
  ["L2 Biotic Implant", "tech", 800, "An early, unstable human amp. While installed you gain a +1 bonus to your power save DC. After you cast a power of 3rd level or higher, make a DC 10 Constitution saving throw or take 1d4 psychic damage from the migraine.",
    { type: "equip", changes: [["system.bonuses.spell.dc", "1"]] }, "Lore: the L2 implants given to the first generation of human biotics, many of them trained at the Jump Zero camp (Mass Effect, Foundation comics)."],
  ["L3 Biotic Implant", "tech", 1200, "The stable successor to the L2. While installed you gain a +1 bonus to power attack rolls.",
    { type: "equip", changes: [["system.bonuses.rsak.attack", "+1"], ["system.bonuses.msak.attack", "+1"]] }, "Lore: the standard human biotic implant after the L2 era (Mass Effect codex)."],
  ["Graybox", "artifact", 5000, "A neural implant that stores a person's memories. Plugged into a reader, it replays them as vivid sensations. Whoever owned it knew secrets someone will kill for.",
    null, "Lore: the graybox at the heart of Kasumi: Stolen Memory (Mass Effect 2)."],
  ["Shadow Broker Dossier", "artifact", 10000, "A complete file on one person: habits, debts, secrets. While you hold it, you have advantage on Charisma and Wisdom (Insight) checks against its subject.",
    null, "Lore: the Shadow Broker's files from Lair of the Shadow Broker (Mass Effect 2)."],
  ["Object Rho Fragment", "artifact", 0, "A shard of a Reaper artifact. It hums when no one is listening. At the end of each long rest while you carry it, make a DC 13 Wisdom saving throw or become indoctrinated.",
    { type: "save", ability: "wis", dc: 13, status: "indoctrinated", duration: 86400, activation: "special" }, "Lore: the Reaper artifact found in the Bahak system in Arrival (Mass Effect 2)."],
  ["Leviathan Orb", "artifact", 0, "A polished, glassy sphere from the deep. Once per day, as an action, a creature you can see within 30 feet makes a DC 15 Wisdom saving throw or is charmed by you for 1 minute. The orb watches back.",
    { type: "save", ability: "wis", dc: 15, status: "charmed", duration: 60, uses: 1, recharge: "day", target: true }, "Lore: the Leviathans' mind-control artifacts (Leviathan, Mass Effect 3)."],
  ["Prothean Memory Shard", "artifact", 3000, "A crystal holding a Prothean's memory. Touching it for one minute lets you relive a scene from fifty thousand years ago and gives advantage on one History check about the Protheans.",
    { type: "none", uses: 1 }, "Lore: Prothean memory shards and Javik's touch-reading (From Ashes, Mass Effect 3)."],
  ["Cipher Transcript", "artifact", 1500, "A record of the Prothean Cipher, the cultural key needed to understand the beacons. While you carry it, you have advantage on checks to interpret Prothean beacons and writing.",
    null, "Lore: the Cipher from Feros (Mass Effect)."],
  ["Overlord VI Core", "artifact", 4000, "A damaged Cerberus VI core built to control geth. While you carry it, you have advantage on Electronics checks against geth and geth systems, and occasionally it sobs.",
    null, "Lore: Project Overlord (Overlord, Mass Effect 2)."],
  ["Husk-Control Emitter", "tech", 6000, "A Cerberus signal emitter. As an action, each husk within 60 feet makes a DC 14 Wisdom saving throw or is stunned until the end of your next turn. 3 charges.",
    { type: "save", ability: "wis", dc: 14, status: "stunned", duration: 6, uses: 3, area: 60 }, "Lore: the husk-control research at Sanctuary (Mass Effect 3)."],
  ["Seeker Swarm Canister", "artifact", 2500, "A sealed canister of Collector seeker insects. As an action, throw it up to 30 feet: each creature in a 10-foot radius makes a DC 14 Constitution saving throw or is paralyzed for 1 minute (save again at the end of each turn). Single use.",
    { type: "save", ability: "con", dc: 14, status: "paralyzed", duration: 60, uses: 1, area: 10 }, "Lore: the Collectors' paralyzing seeker swarms (Mass Effect 2)."],
  ["Genophage Cure Data", "artifact", 0, "Research notes for curing the genophage. Every krogan clan, the salarian STG and Cerberus would kill for it. Price: whatever you dare ask.",
    null, "Lore: Maelon's research and Mordin's cure (Mass Effect 2 and 3), and the STG genophage story in the Foundation comics."],
  ["Remnant Decryption Key", "tech", 500, "A sequence key for Remnant consoles. Expend it to automatically solve one Remnant glyph puzzle. 1 use.",
    { type: "none", uses: 1 }, "Lore: Remnant decryption keys in Mass Effect: Andromeda."],
  ["SAM Node Fragment", "artifact", 20000, "A piece of the hardware that runs a Pathfinder's AI. Illegal in Council space; priceless in Heleus.",
    null, "Lore: SAM, the Pathfinder AI (Mass Effect: Andromeda)."],
  ["Cerberus Prototype Implant", "tech", 3000, "Reaper-derived cybernetics from a Cerberus lab. While installed, you have resistance to necrotic damage and disadvantage on saving throws against indoctrination.",
    { type: "equip", changes: [["system.traits.dr.value", "necrotic"]] }, "Lore: Cerberus's Reaper-tech experiments (Retribution, Mass Effect 3)."],
  ["Spectre Requisition Code", "gear", 0, "A one-time code that lets a Spectre's agent buy one item at half price from any licensed Citadel vendor.",
    { type: "none", uses: 1 }, "Lore: Spectre requisitions and Spectre-only gear (Mass Effect)."],
  // Keepsakes and curios
  ["Thresher Maw Tooth", "keepsake", 250, "A tooth as long as your forearm. Krogan who see it worn as a trophy treat you with new respect: you have advantage on Charisma (Intimidation) checks against krogan.",
    null, "Lore: the krogan Rite of Passage on Tuchanka and the Akuze incident (Mass Effect)."],
  ["Hanar Enkindler Icon", "keepsake", 80, "A small Prothean-styled icon. Hanar who see it are inclined to be polite at length.", null, "Lore: the hanar faith in the Enkindlers."],
  ["Justicar Code Excerpt", "keepsake", 40, "A few lines of the five-thousand-stanza Justicar code, beautifully printed.", null, "Lore: the asari Justicars (Mass Effect 2)."],
  ["Rachni Song Recording", "keepsake", 500, "A recording of a rachni queen's song. People who hear it describe colors.", null, "Lore: the rachni queen on Noveria (Mass Effect)."],
  ["Quasar Chips", "valuable", 100, "Casino chips from the Citadel. Quasar is a card-and-dice game where you try to get as close to 20 as possible without going over.",
    null, "Lore: Quasar machines in Flux and the Silversun Strip (Mass Effect, Mass Effect 3: Citadel)."],
  ["Armax Arsenal Arena Pass", "keepsake", 200, "A season pass to the Citadel's combat simulator. Fight anything you can name, safely, mostly.", null, "Lore: the Armax Arsenal Arena (Citadel, Mass Effect 3)."],
  ["Pinnacle Station Sim Chip", "keepsake", 150, "A recorded combat scenario from the Alliance training station. Running it during a long rest gives you advantage on your next initiative roll.",
    null, "Lore: Pinnacle Station (Mass Effect)."],
  ["Elcor Hamlet Ticket", "keepsake", 300, "A ticket to the fourteen-hour elcor production of Hamlet. With great anticipation: bring snacks.", null, "Lore: the elcor Hamlet advertised on the Citadel (Mass Effect 2)."],
  ["Replica of a Famous Rifle", "keepsake", 400, "A non-firing replica of the old rifle carried by a founder of the Blue Suns. Mercenaries recognize it instantly.", null, "Lore: Zaeed Massani's rifle (Mass Effect 2)."],
  ["Pilgrimage Gift Crate", "valuable", 2000, "Salvaged parts, star charts and medical supplies, packed by a quarian for their return to the Fleet. Giving it to a quarian on Pilgrimage earns a friend for life.",
    null, "Lore: the quarian Pilgrimage."],
  ["Angaran Resistance Token", "keepsake", 0, "A carved token given to friends of the angaran Resistance. Angara who see it are more willing to talk.", null, "Lore: the Resistance on Aya (Mass Effect: Andromeda)."],
  ["Fehl Prime Colonist's Locket", "keepsake", 0, "A small locket from a colony taken by the Collectors. Returning it to the right family is a quest in itself.", null, "Lore: Fehl Prime in Paragon Lost."],
  ["Jump Zero Training Patch", "keepsake", 0, "A patch from the Alliance's first biotic training camp. Older human biotics recognize it, and some of them flinch.", null, "Lore: Brain Camp at Jump Zero (Mass Effect, Foundation comics)."]
];

/* Cost of living (lodging and services) from the ME5e v1.30 data, shown as a codex page. */
export const COST_OF_LIVING = [
  ["Lodging, Poor", "25 per day"], ["Lodging, Modest", "100 per day"], ["Lodging, Comfortable", "300 per day"],
  ["Lodging, Upscale", "750 per day"], ["Lodging, Lavish", "1,500 per day"],
  ["Taxi, within town or city", "1 per kilometer"], ["Shuttle, within a planet", "50"], ["Interplanetary shuttle", "500"],
  ["Starship's passage", "100 per day"], ["Hireling, unskilled", "200 per day"], ["Hireling, skilled", "500 per day, minimum"],
  ["Weapon or armor detailing", "100 to 500"]
];

/* ---------- Roll tables ---------- */
export const TABLES = [
  { name: "Names: Asari", results: ["Aeryn", "Belara", "Calys", "Desha", "Elyra", "Falia", "Ilena", "Jessia", "Kaelin", "Lirena", "Mavi", "Nyreth", "Orissa", "Pelia", "Rhian", "Selvia", "Tessaly", "Vaelis", "Yllara", "Zessa"] },
  { name: "Names: Turian", results: ["Aurex", "Bellatus", "Cassian", "Decimor", "Eradus", "Fenrus", "Galvian", "Horatius", "Invarus", "Kaetus", "Lucan", "Maxor", "Nevian", "Orinthos", "Praxus", "Quintor", "Rhesian", "Sorvan", "Teramis", "Valtus"] },
  { name: "Names: Salarian", results: ["Aelik", "Biran", "Corrin", "Daeso", "Essik", "Feyn", "Gaval", "Haddo", "Irrel", "Jassin", "Kyvin", "Loddin", "Midran", "Navo", "Orrik", "Pellin", "Raeth", "Sorrel", "Tevik", "Vasso"] },
  { name: "Names: Krogan", results: ["Bakra", "Drolm", "Gorrash", "Grukk", "Hargoth", "Jarnak", "Kargesh", "Krull", "Morvak", "Nakmor Dask", "Ortag", "Ravok", "Skarn", "Thrask", "Ulgrom", "Vrek", "Wrask", "Yorvak", "Zarth", "Bekkor"] },
  { name: "Names: Quarian", formula: "1d20", results: ["Aela'Venn", "Bira'Ossan", "Dano'Ketar", "Essa'Rolan", "Fira'Lendo", "Hado'Mirr", "Ilen'Tavo", "Jora'Sev", "Kael'Danno", "Lisa'Nevo", "Mira'Tolen", "Nedo'Vasa", "Oren'Halla", "Pala'Dirin", "Raan'Sola", "Sela'Vorn", "Tavi'Ressa", "Uri'Kanno", "Vael'Shedda", "Zaal'Peri"],
    note: "Add \"vas\" and the current ship, or \"nar\" and the birth ship (table: Quarian Ships)." },
  { name: "Quarian Ships", results: ["Neema", "Rayya", "Idenna", "Moreh", "Tonbay", "Usela", "Alarei", "Qwib-Qwib", "Halla", "Kessra", "Senna", "Velli"] },
  { name: "Names: Drell", results: ["Aeran", "Belen", "Coru", "Dahrik", "Esk", "Feron", "Iros", "Kalun", "Laris", "Meth", "Nayra", "Oril", "Pashe", "Ressen", "Sial", "Tharo", "Uvo", "Valek", "Yeso", "Zhal"] },
  { name: "Names: Batarian", results: ["Balrik", "Doram", "Ekhar", "Galthar", "Hesk", "Jarrak", "Khess", "Lorath", "Morruk", "Naddar", "Ohrek", "Pesh", "Rakhad", "Sorgath", "Tharn", "Urak", "Varrek", "Xhal", "Yarak", "Zekhad"] },
  { name: "Names: Human", results: ["Amara Okafor", "Ben Hollister", "Chen Wei", "Dana Ruiz", "Elias Brandt", "Farah Nadeem", "Gabriel Costa", "Hana Sato", "Ivan Petrov", "Jada Brooks", "Kofi Mensah", "Lena Fischer", "Mateo Silva", "Nia Thompson", "Omar Haddad", "Priya Raman", "Rafael Ortiz", "Sofia Lindqvist", "Tomas Novak", "Yara Haddad"] },
  { name: "Names: Volus and Elcor", results: ["Barla Ven (volus)", "Dorr Tav (volus)", "Kel Morrin (volus)", "Neth Barra (volus)", "Pon Kassar (volus)", "Tullo Vesh (volus)", "Ulmar Dov (volus)", "Zan Hollo (volus)", "Berrak (elcor)", "Dumarr (elcor)", "Goloth (elcor)", "Hemmuth (elcor)", "Kolvar (elcor)", "Lummok (elcor)", "Morrath (elcor)", "Vulkarr (elcor)"] },
  { name: "Planet: World Type", results: ["Garden world, breathable air", "Arid desert", "Frozen tundra", "Ocean world with island chains", "Jungle, humid and loud", "Volcanic, rivers of lava", "Toxic atmosphere, suits required", "Gas giant moon", "Tidally locked, one side scorched", "Barren rock, no atmosphere", "Ecumenopolis, one huge city", "Ruined world, old war damage"] },
  { name: "Planet: Gravity and Weather", results: ["Low gravity (0.4 g): long jumps, slow falls", "Light gravity (0.7 g)", "Earth-like gravity", "Earth-like gravity", "Heavy gravity (1.6 g): Strength checks to climb", "Crushing gravity (2.5 g): heavy armor only", "Constant storms", "Acid rain", "Ion storms that scramble comms", "Extreme cold at night", "Dust storms", "Calm and clear"] },
  { name: "Planet: Point of Interest", results: ["Prothean ruin", "Crashed frigate", "Abandoned research outpost", "Mercenary base", "Eezo deposit", "Mining colony", "Geth listening post", "Smugglers' landing pad", "Thresher maw tracks", "Distress beacon on loop", "Colony that went silent", "Pirate salvage yard", "Remnant-style monolith", "Corporate lab with no records", "Old Alliance probe", "Batarian slaver camp", "Quarian scout ship", "Survey drone that is still working", "Strange signal under the ice", "Nothing, until something moves"] },
  { name: "Mission Hooks", results: ["A colony asks for help after its comm buoy goes dark.", "A Spectre needs someone to recover a stolen VI core, quietly.", "A merc company wants extra guns for a job that sounds too easy.", "A quarian on Pilgrimage needs an escort to a derelict ship.", "A salarian scientist wants samples from a hostile world, alive.", "C-Sec suspects a shipping firm of moving red sand through the Wards.", "An asari matriarch hires bodyguards for a tense negotiation.", "A krogan clan offers payment in favors for help against a rival.", "A Prothean beacon was found by miners who do not know what it is.", "An Alliance patrol vanished near a batarian border system.", "Someone is selling a list of Cerberus sleeper agents.", "A geth ship has been sighted outside the Perseus Veil.", "A hanar preacher's relic was stolen during a sermon.", "A volus banker needs a debt collected, nicely if possible.", "A drell assassin wants help finishing one last job.", "A survey team found a relay that is not on any chart.", "A shipment of medi-gel never arrived at a plague-stricken colony.", "The Shadow Broker sends a message: you have something the Broker wants.", "A friend is accused of murder on Omega and has one day before sentence.", "A vorcha clan has taken over a mining station and is holding the crew."] },
  { name: "Mission Complications", results: ["A second team was hired for the same job.", "The client lied about the target.", "A storm or relay outage cuts off extraction.", "The target is a child, a civilian or an old friend.", "C-Sec or the Alliance shows up at the worst time.", "The loot is a living creature.", "A mercenary company claims the area.", "Someone on the team is being paid by the other side.", "The building is rigged to blow.", "A Reaper artifact is involved and it is affecting people's minds.", "The extraction shuttle is shot down.", "The real prize is information, and someone else is copying it."] },
  { name: "Galactic News", results: ["Council debates new limits on dreadnought construction.", "Blue Suns accused of attacking a Traverse supply convoy.", "Asari consort's new protégé causes a scandal on the Citadel.", "Salarian researchers announce a breakthrough nobody understands.", "Turian fleet maneuvers alarm batarian officials.", "Krogan clan summit on Tuchanka ends with only three deaths.", "Volus trade guild raises tariffs on eezo shipments.", "Elcor theater troupe's twelve-hour drama sells out again.", "Quarian Migrant Fleet requests docking rights at a human colony.", "Extranet rumors of geth ships outside the Veil.", "Hanar diplomats object to a documentary about the Enkindlers.", "Omega power struggle leaves three gangs without leaders.", "ExoGeni denies reports of a missing research team.", "Alliance unveils new frigate, details classified.", "Illium market crash wipes out a dozen trading firms.", "A colony vanishes; officials blame slavers."] },
  { name: "Extranet Headlines, 2185", results: ["Sonax Industries denies chemical weapons use on Garvug.", "Guerrillas on Garvug claim another corporate gunship.", "Hierarchy general defends fortress bombing on Taetrus.", "Separatist video on Taetrus found to carry a virus.", "Omega dock bombing kills dozens in gang war.", "Passenger liner stranded on Omega during fighting.", "Reversal treatment lets dextro and levo diners share a table.", "Volus inventor found dead; patent dispute continues.", "Gene therapy for vorcha lifespan sparks outrage.", "Council classifies all data on the Antilin derelict.", "Ownership of Europa microbes heads to court.", "Strata Pact claims attack on Kopanis tech hub.", "Belan refugee camps still overcrowded months after the comet.", "Lucky-88 winner donates to Belan relief.", "Nekyia Corridor breaks simulstim sales records.", "New Blasto vid announced; hanar groups object to the trailer.", "Krogan warlord storms off stage at Rebellions history debate.", "Human colony goes silent in the Terminus Systems; Alliance has no comment.", "Eden Prime memorial opens to the public.", "Salarian museum exposed as an intelligence front."] },
  { name: "Corporations", results: ["Sonax Industries (private military and occupation)", "Binary Helix (biotech and eco-engineering)", "Guanghui Solutions (gunships and security)", "ExoGeni (colony development and research)", "Elkoss Combine (cheap licensed weapons)", "Hahne-Kedar (armor and weapons)", "Kassa Fabrication (weapons)", "Rosenkov Materials (armor)", "Devlon Industries (weapons and armor)", "Ariake Technologies (weapons)", "Sirta Foundation (medical technology)", "Aldrin Labs (medical and weapons technology)"] },
  { name: "Prothean Finds", results: ["A beacon, still active", "A data disk in an unknown format", "A stasis pod, sealed", "A mural of a war against machines", "A Cipher fragment", "A weapon cache, mostly dust", "A memory shard", "An archive terminal with a failing power cell", "A Prothean VI that thinks it is still 50,000 years ago", "A tomb, and something in it is not dead", "A star chart pointing to a dead relay", "Nothing but an echo, and a voice"] },
  { name: "Reaper War Events", results: ["A colony goes dark; the last message is screaming.", "Refugees arrive with husks among them.", "A Reaper destroyer is sighted in orbit.", "A relay goes offline after a Reaper attack.", "Cerberus troops raid a supply depot.", "An indoctrinated official issues strange orders.", "A war asset becomes available if someone escorts it.", "A krogan war party offers help, for a price.", "A quarian ship broadcasts geth codes.", "Medi-gel shortages hit a field hospital.", "A Prothean device could help the Crucible.", "A heroic last stand needs reinforcements."] },
  { name: "Shady Merchant Wares", results: ["Red sand, cut with something", "A stolen Spectre requisition code", "An L2 implant, used", "A Cerberus prototype implant, 'barely' tested", "A Leviathan orb that is definitely just glass", "Seeker swarm canister, unlabeled", "A Shadow Broker dossier, possibly fake", "Military-grade weapon mod", "Fake holo-ID", "A map to a Prothean ruin", "Black-market medi-gel", "A geth data core that whispers"] },
  { name: "Bar and Club Names", results: ["The Eclipse Room", "Relay Point", "Dark Star", "The Drive Core", "Afterlight", "Purgatory's Edge", "The Thermal Clip", "Krogan's Rest", "The Blue Nebula", "Ward Seven Lounge", "The Mako Pit", "Eezo Lounge", "The Last Relay", "Spectre's Shadow", "The Vorcha Hole", "Zero-G Cantina"] },
  { name: "Ship Names", results: ["Arrow of Palaven", "Bright Horizon", "Calm Before", "Dawn of Thessia", "Eternal Pilgrim", "Far Rannoch", "Glorious Mistake", "Hard Burn", "Iron Varren", "Jade Comet", "Kett-Killer", "Long Haul", "Midnight Broker", "Night's Courier", "Orbital Debt", "Proud Clan", "Quiet Drive", "Relay Runner", "Silent Static", "Tuchanka Thunder"] },
  { name: "Salvage Find", results: ["A crate of thermal clips (2d6)", "1d4 medi-gel", "A damaged omni-tool worth 200 credits for parts", "A weapon mod (roll on the Mods compendium)", "An encrypted OSD (DC 15 Electronics)", "Mineral samples worth 300 credits", "A sealed armor piece (roll on the Armor compendium)", "A credit chit worth 2d6 × 100 credits", "A dead mercenary's holo-ID", "A grenade (random type)", "An eezo shard worth 1,000 credits", "Nothing useful, but the scrap sells for 50 credits", "A Prothean artifact", "A VI that wants to come with you"] },
  { name: "Street Rumors", results: ["The keepers watch everything on the Citadel.", "A Spectre is investigating the docks.", "Someone is buying Prothean junk at double price.", "A biotic gang is recruiting in the lower Wards.", "There is a gun dealer who can get military mods.", "The Shadow Broker's agents meet behind a noodle stand.", "A krogan battlemaster is hiring for something big.", "A quarian ship has been docked for weeks and nobody leaves it.", "C-Sec is paying for information on red sand dealers.", "A turian ex-soldier is training squads for a price.", "Cerberus took over a dead colony and is building something.", "Someone saw a Reaper in a dream, and so did their neighbor."] }
];
