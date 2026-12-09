"""The Seven Years: a levels 1-20 campaign that follows the party through seven years at Hogwarts
and the war that ends them, plus a lore journal (Hogwarts gazetteer from the Headmaster's Guide and
new campaign lore) and the campaign's treasures. Text uses [[npc:Name]], [[foe:Name]] and
[[item:Name]] links that become @UUID links."""
import glob, html, os, re
from lib import make_id, stats, source, md, slug, MODULE
from wnw import equipment_system
import campaign_npcs as npcs
from extras import RawPack
import ws

BOOK = npcs.BOOK
JPACK = "wnw-campaign"
HERE = os.path.dirname(__file__)

# ------------------------------------------------------------------ #
#  Treasures (added to the homebrew item pack)                        #
# ------------------------------------------------------------------ #

TREASURES = [
    ("The Sundial Key", "uncommon", "icons/sundries/misc/key-ornate-iron-black.webp", 0, False,
     "A heavy iron key with a tiny sundial for a bow, found in the Clockwork Hollow at the end of Year One. It opens any door in the Clock Tower, and its shadow always points to the true time. "
     "Once per day, you can turn it in the air as a bonus action to give yourself advantage on your next initiative roll.\n\nIt is also one half of the lock that keeps the castle's Veil-door shut. Aldric Vane wants it very badly."),
    ("Thorne's Pocket Watch", "rare", "icons/tools/navigation/compass-worn-copper.webp", 1, True,
     "*Requires attunement.* Professor Thorne's battered brass watch, given to whichever student earned it. While attuned, you can't be surprised. "
     "Once per long rest, when you or a creature you can see within 30 feet fails a saving throw, you can wind the watch back as a reaction: the creature rerolls the save and must use the new roll."),
    ("Mermaid-Scale Charm", "uncommon", "icons/equipment/neck/necklace-anchor.webp", 0, True,
     "*Requires attunement.* A green scale on a cord, a gift from the merfolk for returning their dead in Year Two. While attuned, you can breathe underwater, you have a swimming speed equal to your walking speed, and you understand Mermish."),
    ("Wolfsbane Locket", "uncommon", "icons/equipment/neck/amulet-carved-stone-cross.webp", 0, True,
     "*Requires attunement.* A locket packed with dried wolfsbane, sealed with Cor Lupi. While attuned, you have advantage on saving throws against lycanthropy, and a creature cursed with lycanthropy that wears it keeps its own mind when it transforms."),
    ("Shadow Tournament Medal", "rare", "icons/commodities/treasure/medal-ribbon-gold-red.webp", 0, False,
     "A dull silver medal from the Club's secret contest of Year Four. Whoever wears it is recognised by members of the Grand Father's Club as a promising recruit: they speak freely around you. "
     "Once per long rest, you can add 1d6 to a Charisma check made against a member of the old families."),
    ("Vane Signet Ring", "very rare", "icons/equipment/finger/ring-stone-snake-gold.webp", 3, True,
     "*Requires attunement.* The Vane family ring, taken from Cassius or given by him in Year Six. While attuned, you gain a +1 bonus to spell attack rolls and spell save DCs, and Vane Manor's wards treat you as family. "
     "It has 3 charges, regained at dawn: spend one to cast Apparition (teleport up to 60 feet to a space you can see) as a bonus action. "
     "**Curse.** The Grand Father always knows roughly where the ring is."),
    ("Lantern of the Living", "legendary", "icons/sundries/lights/lantern-iron-lit-yellow.webp", 0, True,
     "*Requires attunement.* A plain tin lantern that Professor Thorne kept in the Clockwork Hollow, lit with a flame from each of the four house common rooms. While attuned, it sheds bright light in a 30-foot radius. "
     "Undead and creatures from behind the Veil can't willingly enter the bright light, and Morgana loses her Veil-Born trait while she is inside it. Creatures of your choice in the light have advantage on death saving throws. "
     "It goes out if the bearer drops to 0 hit points, and someone else must spend an action to relight it."),
]


def build_treasures(pack):
    f = pack.folder("Treasures of the Seven Years", sort=30, color="#8a6a1e")
    for name, rarity, img, charges, attune, text in TREASURES:
        system = equipment_system(md(text), BOOK, "trinket", weight=0.5, price=0)
        system["rarity"] = rarity
        system["properties"] = ["mgc"]
        if attune:
            system["attunement"] = "required"
        if charges:
            system["uses"] = {"max": str(charges), "spent": 0, "recovery": [{"period": "dawn", "type": "recoverAll"}]}
        pack.item(name, "equipment", system, img, folder=f, key=f"seven-years-{name}",
                  flags={"kind": "homebrew", "campaign": "seven-years"})


# ------------------------------------------------------------------ #
#  The campaign                                                       #
# ------------------------------------------------------------------ #

RUNNING = """
*The Seven Years* takes a party of new students from the Sorting at eleven to the last battle at seventeen, and out the other side at level 20. Each school year is one chapter. The famous story of those years happens around them, mostly offstage: the party has its own mystery every year, threaded through one secret that grows with them.

### The Secret in One Paragraph

Before she died, the enchantress Morgana bound what was left of herself to four objects: a locket, a mirror, a hairpin, and a splinter of the Veil. For three hundred years, an old-blood society that calls itself **the Grand Father's Club** has been gathering them. Its current Grand Father, the school governor **Lord Aldric Vane**, means to use the chaos of the coming war to open the Veil and bring Morgana back as his ally. Hidden in the castle's Clock Tower is the one thing that can stop him: the door-lock the founders built, and the old professor, **Ignatius Thorne**, who keeps it. Over seven years, the party finds the lock, faces each of Morgana's anchors, and decides what to do with the Grand Father's son.

### Levels by Year

| Year | Chapter | Levels | Main foes |
|---|---|---|---|
| One | The Ticking Wall | 1 to 3 | Clockwork Sentinels, a Boggart, the Clockwork Warden |
| Two | Whispers in the Water | 3 to 5 | Grindylows, Acolytes, Inferi, Cassius Vane |
| Three | Moon over Hogsmeade | 5 to 7 | Packblood Zealots, a Dementor, a Werewolf |
| Four | The Shadow Tournament | 7 to 9 | Gringotts Enforcers, Acromantulas, a dragon (to avoid) |
| Five | The Memory Thief | 9 to 12 | Rogue Obliviator, Hit Wizards, Veil-Wraiths |
| Six | The Mirror and the Cistern | 12 to 14 | Masked Followers, Inferi, the Ancient Basilisk, Cassius again |
| Seven | The Year Without School | 14 to 17 | Snatchers, Witch-Finders, Rourke, giants, Dark Lieutenants |
| Finale | The Battle and the Veil | 17 to 19 | Lord Aldric Vane |
| Epilogue | Morgana Unbound | 19 to 20 | Morgana |

Use milestone levelling. Each chapter below says when the party levels: usually once at the winter holidays and once at the end of the year.

### How a School Year Runs

- **Autumn term (September to December):** the mystery starts. Classes, rivalries, Quidditch, and the first clue.
- **Winter holidays:** the party can stay at the castle (more mystery) or go home (family, the wider world, a bit of downtime). Usually a level.
- **Spring term (January to May):** the stakes rise. Hogsmeade weekends from Year Three.
- **Exams and the finale (June):** a skill challenge for the exams, then the year's climax, then the feast and the train home. Usually a level.
- **Summer:** downtime: brewing, jobs in Diagon Alley, family trouble, letters from friends. One short adventure every second summer is plenty.

### School Life

- **House Points.** Award 5 to 50 points for brave, clever or kind play, and take them away for getting caught. Track all four houses; the House Cup at the end of the year is a real reward (each member of the winning house gets inspiration at the start of the next year).
- **Classes.** Run one class scene per session at most. A good scene teaches a spell the party will need later in the year.
- **Detention.** Getting caught is a hook, not a punishment: detentions take the party to the Forbidden Forest, the Trophy Room, the caretaker's files, or a professor who knows something.
- **Exams.** A skill challenge: each student makes three checks (one for their best subject, one for their worst, one for the practical). Three successes is an Outstanding, two an Acceptable. A professor impressed by an exam answer becomes an ally next year.
- **Rules.** The *Homebrew: Lore & Legends* journal has optional Dueling rules (use them from Year Two) and the Statute of Secrecy breach track (use it in summers and in Year Seven).

### The Famous Story

The party's years line up with a famous seven years at the castle, and your table will know what happens in them. Let it happen near the party, not to them: the party hears the rumours, sees the aftermath, maybe helps in a small way. Their own mystery is the one they solve. Each chapter has a short **The Year Around You** note that says what to keep in the background.
"""

YEARS = [
    ("Year One: The Ticking Wall", """
*Levels 1 to 3. The party are first-years.*

**The Year Around You.** A famous first-year has arrived, and the whole school is staring at him. A forbidden corridor is off-limits and there are rumours about what's in it. Keep all of that in the corner of the eye.

### The Hook

On the first night, after the Sorting, the castle's great clock stops at 11:11 and starts again a minute later. Everyone else forgets it happened. The party doesn't. Over the next weeks, the clock skips again, and each time a student goes missing for exactly a minute, coming back with a cog-shaped burn on one palm and no memory of where they went.

### Autumn Term

- **The first lessons.** In Arithmancy-for-beginners (an optional club run by [[npc:Professor Ignatius Thorne]]), Thorne gives the party a puzzle: the castle's clock has 13 hours on its inner face. Why?
- **The rival.** [[npc:Cassius Vane (Year Two)]] (use the same stats, but with only one friend) picks a fight in the Entrance Hall and is clearly looking for the Clock Tower too. His father, Lord Aldric Vane, is a school governor and visits more often than he should.
- **The boggart in the Clock Tower Basement.** Following a missing student, the party finds a [[npc:Boggart]] in a wardrobe of spare clock parts. Beating it gets them the first clue: a brass plate reading *HORA TERTIA DECIMA* (the thirteenth hour).
- **Level 2** when the party first enters the Clock Tower Basement on purpose.

### Winter Holidays

If the party stays, Thorne invites them to Christmas tea and lets slip that the clock was built by a founder's apprentice "to keep something shut". If they go home, a letter follows them: someone has been asking their families about them.

### Spring Term

- **Clockwork in the walls.** Small [[npc:Clockwork Sentinel]]s start appearing in the corridors at night, rewinding paintings and following students. Two or three at a time is a fair fight at level 2.
- **The thirteenth hour.** The party works out that the clock strikes thirteen only on the night of a new moon, when you stand in the Clock Tower Courtyard and count. A detention with the [[npc:Castle Caretaker]] is the easiest way to be out late.
- **Cassius gets there first.** He's been sent by his father to fetch "a key". He gets lost in a time-pocket, and the party has to decide whether to save him.

### Finale: The Clockwork Hollow

Behind the thirteenth hour is a dusty chamber where time runs slow: the **Clockwork Hollow**. Its guardian is the [[npc:Clockwork Warden]], with two Clockwork Sentinels. The party can fight it, or stop its pendulum heart, or prove they're students (the Warden obeys anyone wearing house colours who can answer a Latin riddle). Inside, on a plinth, is [[item:The Sundial Key]], and a door with no handle that is cold to the touch.

Thorne arrives, out of breath, and tells them part of the truth: the door leads somewhere it shouldn't, and the key keeps it shut. He'd like them to keep it, "because no one will look for it on an eleven-year-old".

**Level 3** at the end-of-year feast.

### Rewards

The Sundial Key; 50 points to each of the party's houses; Thorne's trust. Cassius owes them a life debt and hates that he does.
"""),
    ("Year Two: Whispers in the Water", """
*Levels 3 to 5. The party are second-years.*

**The Year Around You.** Students are being found petrified, and the whole school is afraid of something in the walls. Keep it frightening, keep it someone else's job, and use the fear: no one is looking at the lake while everyone is looking at the walls.

### The Hook

A tarnished silver locket turns up in the lost property box. It won't open. Whoever holds it sleeps badly and wakes with lake water on their feet. By October, three students, including the party's friend Wren Abernathy, are sleepwalking to the Black Lake at night. The locket is the [[item:Whispering Locket]], the first of Morgana's anchors.

### Autumn Term

- **Sleepwalkers.** Following Wren to the shore at night means getting past a prefect ([[npc:Prefect]]) and a dozen [[npc:Grindylow]]s in the shallows.
- **The Club's recruiters.** Three fifth-years have started a "study society" for students from the right families. They're [[foe:Acolyte of the Grand Father]]s (treat them as level-appropriate: use the Hogwarts Student stats for most, and one Acolyte as their leader). Cassius has been invited. So has Imogen Sallow, who comes to the party for help.
- **Level 4** when the party first takes the locket away from Wren.

### Winter Holidays

The locket keeps returning to whoever last held it. Professor Thorne can't destroy it: "nothing I know can". He suggests asking the merfolk, who have lived in the lake longer than the castle has stood.

### Spring Term

- **Under the lake.** With Gillyweed (stolen from the Potionmaster's Storeroom) or the Bubble-Head Charm, the party visits the merfolk village. The [[npc:Merperson Guard]]s won't fight unless provoked; their chieftain will trade: the Club drowned four merfolk in 1693 to hide something on the lake bed, and the merfolk want their bones back.
- **Dueling Club.** A professor starts a dueling club. Cassius challenges a party member (use the Dueling rules).
- **The sunken shrine.** On the lake bed is a stone chapel the Club built in 1693, guarded by four [[npc:Inferius|Inferi]] (the drowned merfolk, and they can be laid to rest instead of destroyed). Inside: a carving of Morgana, and a list of the Club's first members.

### Finale: The Drowned Chapel

On the night of the last exam, the locket takes Wren and walks her into the lake to the chapel, where the Acolytes are waiting to take the locket to their Grand Father. Fight underwater (disadvantage on spell attacks beyond 30 feet), break the locket's hold on Wren (a DC 13 Charisma check from a friend, or knocking her out), and drive off the Acolytes and Cassius ([[npc:Cassius Vane (Year Two)]]).

The locket can't be destroyed yet. Thorne seals it in the Clockwork Hollow, behind the Sundial Key.

**Level 5** at the end-of-year feast.

### Rewards

[[item:Mermaid-Scale Charm]] for each character who helped return the merfolk dead; the merfolk as allies; the Club's member list (names the party will meet again).
"""),
    ("Year Three: Moon over Hogsmeade", """
*Levels 5 to 7. The party are third-years, and Hogsmeade weekends begin.*

**The Year Around You.** An escaped prisoner is on the loose and dementors guard the school gates. The new Defence teacher is kind, shabby and often ill. Use the dementors: they make the grounds dangerous after dark, and the party learns early why chocolate matters.

### The Hook

On the first Hogsmeade weekend, a student is found in the snow behind the Shrieking Shack with a bite on his arm: Tobias Okafor, the party's Hufflepuff friend. The bite isn't from an animal. A werewolf cult, the Packblood, has started hunting children, and someone in the Club is paying for it.

### Autumn Term

- **Hogsmeade.** Use the Hogsmeade Weekend scenes from *Lore & Legends*. The hooded figure in the Hog's Head is a [[foe:Packblood Zealot]] recruiting the lonely and the bitten.
- **Dementors at the gate.** On a night out of bounds, a [[npc:Dementor]] drifts in from the grounds. At level 5 the party can't win this fight: they can run, hide, eat chocolate, and survive. The lesson is that they will need a Patronus.
- **Tobias's first moon.** Tobias turns on the first full moon of December. Use the [[npc:Werewolf (Transformed)]] stats, and give the party a reason not to hurt him.
- **Level 6** at the winter holidays.

### Winter Holidays

Thorne teaches the party [[item:Cor Lupi]] and helps them make a [[item:Wolfsbane Locket]] for Tobias. Meanwhile, a Ministry wizard ([[npc:Ministry Wizard]]) visits Tobias's family about "registration".

### Spring Term

- **Tracking the pack.** The cult meets in the Shrieking Shack and in an abandoned muggle farm beyond Hogsmeade. Two or three Packblood Zealots at a time; the Werewolf Hunter feat makes a good reward.
- **The Club's money.** The Zealots are paid in Galleons stamped with the Vane crest. Someone in the Club wants a frightened, divided school.
- **Patronus lessons.** A friendly professor teaches the Patronus Charm to anyone who asks after the dementor incident.

### Finale: The Shrieking Shack

On the June full moon, the Packblood plan to bite every student at the end-of-exams picnic by the lake. The party fights them in the Shrieking Shack and in the tunnel beneath the Whomping Willow: four Packblood Zealots, transformed, and a Dementor drawn by the fear. Tobias, wearing his locket, can fight on the party's side if he's been treated well.

Their leader, [[npc:Rourke, the Packblood Alpha]], watches from the trees and leaves before the end. He'll be back in Year Seven.

**Level 7** at the end-of-year feast.

### Rewards

The Wolfsbane Locket; the Patronus Charm; Tobias's lifelong loyalty; a grateful (and suspicious) Ministry.
"""),
    ("Year Four: The Shadow Tournament", """
*Levels 7 to 9. The party are fourth-years.*

**The Year Around You.** A famous tournament comes to the castle, with champions from three schools, dragons and a maze. The party aren't old enough to enter. That's exactly why the Club approaches them.

### The Hook

A black envelope appears under each character's pillow (and Cassius's, and Imogen's): an invitation to the **Shadow Tournament**, a secret contest the Club has run every tournament year since 1294. The prize is "a glimpse of the past". The forfeit for refusing, or telling, is never stated. Three tasks, one each term.

### First Task: The Goblin's Silver (Autumn)

Steal a goblin-made dagger from a Gringotts vault (and return it to the goblins, if the party is wiser than the Club). Use the Gringotts goods and the [[foe:Gringotts Enforcer]] stat block. A goblin named Grimble catches them and, if treated fairly, becomes an ally for life (a good moment for the Goblin-Friend feat). Run it as a heist with a Curse-Breaker's Kit, a vault cart and a waterfall that washes away disguises.

**Level 8** after the first task.

### Second Task: The Egg (Winter)

Take a dragon egg from the tournament's own dragons, the night before the champions face them, and put it back unharmed. This is not a fight: the [[npc:Tournament Dragon]] is far beyond them. Run it as a stealth and distraction challenge. If the dragon wakes, the party has three rounds to get out of the enclosure before she finishes them.

### Third Task: The Inner Maze (Spring)

The Club's maze is in the Forbidden Forest, not on the pitch: an Acromantula hollow that the Club bargains with. Two [[npc:Acromantula]]s, webs, a [[npc:Boggart]] in a hollow tree, and Cassius racing them to the centre.

### Finale: The Glimpse

At the centre of the maze is the prize: the [[item:Mirror of Last Words]], held up by Aldric Vane himself in a mask. Whoever reaches it first can ask one question of a dead goblin's reflection (the vault-guard the Club murdered in 1890). The answer reveals the Club's true aim: *"The Grand Father wants the enchantress back."*

Aldric offers the winner a place in the Club. If the party refuses, he doesn't fight (not yet); he simply leaves, and takes the Mirror with him. If Cassius wins, the party sees him take the offer, and his face as he does it.

**Level 9** at the end of the year.

### Rewards

[[item:Shadow Tournament Medal]] (the Club still thinks they might join); Grimble's friendship; the first name of their true enemy.
"""),
    ("Year Five: The Memory Thief", """
*Levels 9 to 12. The party are fifth-years, with O.W.L.s to sit.*

**The Year Around You.** A dark lord has returned, and the Ministry insists he hasn't. A Ministry official takes over the school, decrees go up on the walls, and students start teaching each other defence in secret. The party might join that secret group, or start their own.

### The Hook

Professor Thorne doesn't recognise them. In September, he greets the party politely, as strangers, and doesn't remember the Clockwork Hollow. Someone has erased years of his memory, and the Whispering Locket is no longer behind the Sundial Key.

### Autumn Term

- **Memory traces.** [[item:Memoria Revelio]] shows memory charms all over the castle: the staff room, the Clock Tower, the caretaker's office. A [[foe:Rogue Obliviator]] is working for the Club inside the Ministry's school inspection team.
- **The new decrees.** Every rule the Ministry posts makes it harder to move around at night. Use [[npc:Hit Wizard]]s as the inspectors' enforcers. Getting caught means a memory charm, not a detention.
- **Restoring Thorne.** A Pensieve, the Mirror (if they can get it), or a long, patient Healing ritual can return his memories. It takes until the winter holidays.
- **Level 10** at the winter holidays, once Thorne remembers.

### Winter Holidays

Thorne tells them everything: Morgana, the four anchors, and that the door in the Clockwork Hollow is a crack onto the Veil itself, the arch in the Department of Mysteries. "Your key keeps our side shut. If the Club holds the Shard of the Veil, they can open the other side."

### Spring Term

- **O.W.L.s and secret lessons.** Run the exams as normal, and the secret defence lessons as training montages (and a raid by the inspectors).
- **The Obliviator unmasked.** Catch the Rogue Obliviator with [[item:Echo Ink]] and the [[item:Tattle-Tale Teacup]]. He knows where the Club will strike: the Department of Mysteries, at the end of term.
- **Level 11** after the Obliviator falls.

### Finale: The Death Chamber

The party gets into the Ministry the same night as the famous battle there, through a different door. In the Death Chamber, a [[npc:Dark Lieutenant]] is chipping a [[item:Shard of the Veil]] from the arch. Behind him, things come through: three [[foe:Veil-Wraith]]s. A [[npc:Senior Auror]] can arrive at the end as reinforcement, or not at all.

The party can't stop the shard leaving the room. They can make sure the Lieutenant pays for it, and they can see who takes it: Cassius.

**Level 12** at the end of the year.

### Rewards

Thorne, restored; the [[npc:Auror]]s' respect (an Auror contact for Years Six and Seven); [[item:Thorne's Pocket Watch]], which Thorne gives to whichever student stood between him and the Obliviator.
"""),
    ("Year Six: The Mirror and the Cistern", """
*Levels 12 to 14. The party are sixth-years.*

**The Year Around You.** The war is in the open. A famous student is having private lessons with the headmaster, and another is clearly on a secret mission. The year ends in grief on top of a tower. Let the party be nearby on that night, fighting their own fight.

### The Hook

Morgana is awake. With the Locket and the Shard both in the Club's hands, her shade can walk the castle at night: candles gutter, portraits whisper the name Morgana, and Wren Abernathy, who once wore the locket, starts hearing her again. Cassius is back at school, wearing his father's signet ring, and he looks terrible.

### Autumn Term

- **The Shade.** [[npc:Morgana's Shade]] appears, but only to talk. She is courteous, she flatters, and she offers each character something they want. Fighting her at level 12 is possible but she simply reforms near an anchor.
- **How to unmake an anchor.** The answer is in the Restricted Section and in the merfolk's songs: each anchor must be undone its own way. The **Locket**: speak Morgana's true name into it (written in the Drowned Chapel, Year Two). The **Mirror**: show it a happy memory freely given, which it can't bear. The **Hairpin**: a goblin smith must reforge it. The **Shard**: it must go back into the arch, or through the door in the Clockwork Hollow.
- **Level 13** at the winter holidays.

### Winter Holidays: Vane Manor

Imogen Sallow smuggles the party into the Vanes' Christmas ball. Run it as a heist among [[npc:Masked Follower]]s without masks, Ministry guests, and Aldric himself, all charm. The Locket is in the cellar cistern, guarded by the Vane family's oldest secret: an [[npc:Ancient Basilisk]], raised from an egg in 1693. Bring a rooster, a mirror, or a very good plan.

### Spring Term

- **The cave of inferi.** The Mirror of Last Words is kept in a sea cave on the Club's private coast, behind a lake of [[npc:Inferius|Inferi]]. A fire charm and a good boat do a lot of work.
- **Cassius cracks.** [[npc:Cassius Vane (Year Six)]] has been ordered to let the Club into the castle at the end of term. He tries to do it, and tries not to. Every time the party talks to him instead of fighting him, use his Torn trait.
- **Level 14** after the party destroys its first anchor.

### Finale: The Night on the Tower

On the night the castle's defences are breached, the Club sends four Masked Followers and a Dark Lieutenant to the Clock Tower for the Sundial Key, while the famous tragedy happens elsewhere. Cassius stands with the Club or with the party, depending on everything before. Thorne, defending the Hollow, may die here: let the dice and the party decide.

### Rewards

At least one anchor destroyed; the [[item:Vane Signet Ring]] (if Cassius gives it up, or the party takes it); the knowledge that next year there will be no school as they know it.
"""),
    ("Year Seven: The Year Without School", """
*Levels 14 to 17. The party would be seventh-years, if school were safe.*

**The Year Around You.** The dark lord's followers run the Ministry and the castle. Muggle-borns are hunted. Three famous friends are on the run looking for something. So are the party.

### Choose the Shape of the Year

Let the players choose: **go back to the castle** and run a resistance under the new regime (Dark Lieutenants as teachers, Snatchers in Hogsmeade), or **go on the run** to hunt the last anchors. Either way, the three missions below happen, in any order.

### Mission: The Vane Vault (the Hairpin)

[[item:Morgana's Hairpin]] is in the Vane vault at Gringotts, deeper than any vault the party saw in Year Four. Grimble, if he's their friend, gets them in and offers the goblin smith who can reforge it, for a price (the Hairpin's black bone belongs to the goblins). [[foe:Gringotts Enforcer]]s, a [[npc:Tournament Dragon]] chained in the deep vaults (this time they can fight it, or free it), and the Statute of Secrecy if they escape into muggle London.

### Mission: Agatha's Fortress (the Mirror, or whichever anchor is left)

The Club has given an anchor to its strangest ally: [[npc:Sister Agatha Crane, Witch-Finder General]], who runs a hidden order of [[foe:Witch-Finder Inquisitor]]s from a ruined abbey. She believes the Club will expose the wizarding world and that she will burn it. Her abbey is full of muggles who don't deserve to die and cold iron that makes spells fail. Use the Statute breach track.

### Mission: The Pack and the Giants (allies, not anchors)

[[npc:Rourke, the Packblood Alpha]] returns with a pack of [[foe:Packblood Zealot]]s and two [[npc:Mountain Giant]]s, promised the castle grounds as their reward. Stop them before the final battle, or face them there. Tobias, with his Wolfsbane Locket, can lead the party to them.

### On the Road

[[npc:Snatcher]] gangs, Ministry checkpoints, Dementors, friends who need hiding and a radio that broadcasts the names of the dead. Use Hogsmeade's Hog's Head as a safe house, and Thorne (if alive) as the voice on the other end of a two-way mirror.

**Level 15** after the first mission, **Level 16** after the second, **Level 17** after the third.

### Rewards

The anchors destroyed (each one weakens the epilogue's Morgana); the [[item:Lantern of the Living]], which Thorne (or his will) leaves the party, to be lit with a flame from each house's common room.
"""),
    ("Finale: The Battle and the Veil", """
*Levels 17 to 19.*

**The Battle Around You.** The famous battle for the castle comes. The professors defend the walls, students who stayed fight beside them, and the end is coming whatever the party does. Give the party a front of their own.

### The Party's Front

While the great battle rages, Aldric Vane walks into the Clock Tower. He has the Shard of the Veil (if it survived), and he has worked out that the Sundial Key isn't needed if you simply break the door.

- **Act 1: Hold the bridge.** The party defends the Suspension Bridge or the Viaduct with the school's last defenders: [[npc:Seventh-Year Duelist]]s and [[npc:Prefect]]s against [[npc:Masked Follower]]s and a [[npc:Mountain Giant]]. Every round they hold, a wave of younger students escapes.
- **Act 2: The Clock Tower.** The clock strikes thirteen in the middle of the day. Through the Clock Tower Courtyard, past [[npc:Clockwork Warden]]s that now obey whoever holds the Sundial Key, and up through the gears. **Level 18** when they reach the top.
- **Act 3: The Grand Father.** In the Clockwork Hollow, the door is open a crack, and the cold is coming through. [[npc:Lord Aldric Vane, the Grand Father]] fights with two [[npc:Dark Lieutenant]]s and every anchor still intact (each one gives him an extra use of Legendary Resistance). If Cassius is with the party, his father's Avada Kedavra is meant for him.

When Aldric falls, the door doesn't close. Something on the other side is pushing.

**Level 19.**
"""),
    ("Epilogue: Morgana Unbound", """
*Levels 19 to 20.*

### Through the Door

[[npc:Morgana Unbound]] steps out of the Veil into the Clockwork Hollow, or the party steps in after her: a grey, endless hall of arches, where the dead watch and remember. Every anchor the party destroyed has taken 50 hit points and a Legendary Resistance from her. The [[item:Lantern of the Living]] holds her Veil-Born trait at bay.

To end her, the party must reduce her to 0 hit points while the door is open, then close it: one character turns the Sundial Key from the inside. Someone has to be the last through. That's the final choice of the campaign. A character who stays behind can be pulled back by their friends with an act of real sacrifice, or not. Leave it to the table.

**Level 20** when the door closes.

### After

Run one scene per character, years later. Who teaches at the castle? Who becomes an Auror, a curse-breaker, a minister? Did Cassius live, and what did he do with his name? What did Wren, Tobias, Imogen and Pip become? Does the clock still strike thirteen, once a year, on the night of the new moon?
"""),
]

# ------------------------------------------------------------------ #
#  Lore                                                               #
# ------------------------------------------------------------------ #

LORE = [
    ("The Grand Father's Club", """
The Club began in the winter of 1693, a year after the Statute of Secrecy was signed. Twelve old families met in a manor near Hogsmeade, furious that wizards would now hide from muggles instead of ruling them. They swore to bring the old order back, however long it took, and elected a leader they called **the Grand Father**: not a title of age, but of the family they meant to make of the wizarding world.

### What the Club Is

On the surface, a dining society: black tie, old port, a seat at the Wizengamot for nearly every member. Underneath, a patient conspiracy with three rules: never fight in the open, always back the winning side, and never stop looking for the enchantress's relics.

- **Membership.** Twelve families at the founding, about thirty now. Each member takes a vow on a drop of their own blood. Leaving the Club is not something that happens.
- **Methods.** Money (Gringotts accounts, then Gringotts shares), influence (school governors and Ministry heads), and deniable tools: werewolf cults, witch-finders, obliviators, curious students.
- **The Shadow Tournament.** In every tournament year since 1294 (older than the Club; they inherited it), the Club tests young witches and wizards in secret. Winners are offered membership. Losers are rarely heard from again.

### Why Morgana

The founding Grand Father, Edric Vane, found a book in the Drowned Chapel: Morgana had made herself four anchors before her death, and anyone who gathered them could call her back. The Club has collected three of them over three centuries and lost them again more than once. Lord Aldric Vane, the twenty-third Grand Father, believes the coming war is his chance: with the Veil open and Morgana at his side, whichever dark lord wins will need the Club more than the Club needs him.

### Signs of the Club

- A signet ring with a coiled serpent eating a clock hand.
- Galleons stamped with the Vane crest, used to pay for dirty work.
- A toast, "To the family", which members always drink twice.
"""),
    ("Morgana's Anchors", """
Morgana was the great enchantress of the old stories: half-sister to a king, pupil of a great wizard, and his rival. The stories say she died. The Club knows better. She bound the most stubborn part of herself to four objects, hid them, and waited.

| Anchor | Where it starts | Year | How to unmake it |
|---|---|---|---|
| [[item:Whispering Locket]] | The castle's lost property box | Two | Speak Morgana's true name into it. The name is carved in the Drowned Chapel. |
| [[item:Mirror of Last Words]] | The Club's sea cave | Four, then Six | Show it a happy memory freely given; it was made to hold only last words. |
| [[item:Morgana's Hairpin]] | The Vane vault at Gringotts | Seven | A goblin smith must reforge it into something else; the bone is goblin-carved. |
| [[item:Shard of the Veil]] | The Death Chamber's arch | Five, then Seven | Return it to the arch, or throw it through the door in the Clockwork Hollow. |

### Rules for Anchors

- An anchor can't be destroyed by damage. Fiendfyre, basilisk venom and goblin silver all fail; they only quiet it for a day.
- While an anchor exists, [[npc:Morgana's Shade]] reforms near it 1d10 days after being destroyed.
- A creature attuned to an anchor has disadvantage on saves against Morgana's Possession.
- Each anchor destroyed before the finale weakens [[npc:Morgana Unbound]] (50 fewer hit points and one fewer Legendary Resistance) and Aldric Vane (one fewer Legendary Resistance).
"""),
    ("The Clockwork Hollow", """
When the founders built the castle, they discovered that one of its foundations stood over a thin place: a crack onto the Veil, the same nothing that lies beyond the arch in the Department of Mysteries. They couldn't close it. They could hide it.

A founder's apprentice, a clockmaker named Hesper Quill, built the great clock over the crack and the **Clockwork Hollow** inside it: a chamber where time runs slow, reachable only at the thirteenth hour of a new-moon night. Its door is locked from our side by [[item:The Sundial Key]]. Its guardians are the [[npc:Clockwork Warden]] and its [[npc:Clockwork Sentinel]]s, which obey anyone in house colours who can answer Hesper's riddle:

*"I have hands but hold nothing, a face but see nothing, and I strike without anger. What am I?"*

Since the eighteenth century, one member of staff has always been the Hollow's keeper. The current keeper is [[npc:Professor Ignatius Thorne]], who took the job in 1961 and has never told the headmaster.

### Inside the Hollow

- A round room of brass and stone, full of stopped clocks. Time inside runs at a tenth of its speed: an hour inside is six minutes outside.
- The door with no handle, frost on its edges. Pressing an ear to it, you can hear voices.
- Hesper Quill's workbench and her diaries, which explain the anchors (she knew Morgana's true name, and wrote it backwards).
- The [[item:Lantern of the Living]], unlit, on a hook.
"""),
    ("Classmates and Allies", """
The party's year-mates and friends. Give each player a reason to care about at least two.

- **Wren Abernathy (Ravenclaw).** Clever, anxious and stubborn. Possessed by the Locket in Year Two, she hears Morgana more than anyone. If the party keeps her close, she becomes the one who finds Morgana's true name. *Use the Hogwarts Student stats, then Seventh-Year Duelist from Year Five.*
- **Tobias Okafor (Hufflepuff).** Big, gentle, the best at Herbology in the year. Bitten in Year Three. With his Wolfsbane Locket he keeps his mind under the moon, and in Year Seven he leads the party to the Packblood. *Werewolf (Transformed) on full moons.*
- **Imogen Sallow (Slytherin).** Cassius's cousin, sharp-tongued and cleverer than him. Her family is in the Club, and she wants out. She smuggles the party into Vane Manor in Year Six. *Hogwarts Student, then Seventh-Year Duelist.*
- **Pip Fairweather (Gryffindor).** Muggle-born, loud, and never without a camera. Pip's photographs are the party's best evidence and the Statute's worst nightmare. *Hogwarts Student.*
- **Cassius Vane (any house, usually Slytherin).** The rival. See [[npc:Cassius Vane (Year Two)]] and [[npc:Cassius Vane (Year Six)]]. He was raised to believe he'd be the twenty-fourth Grand Father. The campaign asks whether he wants to be.
- **Professor Ignatius Thorne.** Arithmancy professor and keeper of the Clock Tower. See [[npc:Professor Ignatius Thorne]].
- **Grimble.** A Gringotts goblin, met in Year Four. He hates the Vanes for what they did to his grandfather in 1890, and will bend the bank's rules once for friends who treat him as an equal.
- **Old Martha.** The landlady of a muggle pub near the Hog's Head's back door, a squib, who has hidden runaways in her cellar for forty years. The party's safe house in Year Seven.

### Villains

- **Lord Aldric Vane, the Grand Father.** [[npc:Lord Aldric Vane, the Grand Father]]. Courteous, generous, and utterly cold.
- **Morgana.** [[npc:Morgana's Shade]], then [[npc:Morgana Unbound]].
- **Sister Agatha Crane.** [[npc:Sister Agatha Crane, Witch-Finder General]].
- **Rourke.** [[npc:Rourke, the Packblood Alpha]].
"""),
]


def notion_page(title_part):
    for f in sorted(glob.glob(os.path.join(HERE, "notion", "*.md"))):
        head = open(f).readline()
        if title_part in head:
            return open(f).read()
    return ""


def notion_to_html(text):
    text = re.sub(r"^# @(title|path).*\n", "", text, flags=re.M)
    text = re.sub(r"```yaml.*?```\n*", "", text, flags=re.S)
    text = re.sub(r"<image [^>]*/>\n*", "", text)
    text = re.sub(r"\(These are the ones to give me a paragraph on\):\n*", "", text)
    return ws.to_html(ws.clean(text))


def gazetteer_pages():
    parts = [notion_page("01 — Entrance to 4th Floor"), notion_page("02 — Towers to 2nd Floor"),
             notion_page("03 — Towers to Northeast"), notion_page("04 — Southeast to Northwest")]
    pages = []
    if all(parts):
        pages.append(("Hogwarts: The Castle", notion_to_html("\n".join(parts[:3]).split("# Hogwarts Grounds Outline")[0])))
        grounds = "# Hogwarts Grounds Outline" + parts[2].split("# Hogwarts Grounds Outline", 1)[1] + "\n" + parts[3]
        pages.append(("Hogwarts: The Grounds", notion_to_html(grounds)))
    for title, name in (("Hogsmeade", "Hogsmeade"), ("History of Magic", "History of Magic"), ("Wizarding Adventures", "Wizarding Adventures")):
        t = notion_page(f"@title {title}")
        if t:
            pages.append((name, notion_to_html(t)))
    return pages


def resolver(item_ids, npc_ids, foe_ids):
    def link(m):
        kind, name = m.group(1), m.group(2)
        label = name
        if "|" in name:
            name, label = name.split("|", 1)
        table = {"item": ("wnw-homebrew", "Item", item_ids), "npc": (npcs.PACK, "Actor", npc_ids),
                 "foe": ("wnw-homebrew-foes", "Actor", foe_ids)}[kind]
        pack, dtype, ids = table
        if name not in ids:
            raise KeyError(f"Unknown {kind} link: {name}")
        return f"@UUID[Compendium.{MODULE}.{pack}.{dtype}.{ids[name]}]{{{label}}}"
    return lambda text: re.sub(r"\[\[(item|npc|foe):([^\]]+)\]\]", link, text)


def journal(name, pages, sort=0):
    jid = make_id(JPACK, name)
    page_docs = []
    for i, (title, content) in enumerate(pages):
        pid = make_id(JPACK, name, "page", title)
        page_docs.append({"_id": pid, "_key": f"!journal.pages!{jid}.{pid}", "name": title, "type": "text",
                          "title": {"show": True, "level": 1}, "text": {"format": 1, "content": content},
                          "sort": (i + 1) * 100000, "ownership": {"default": -1}, "flags": {}, "_stats": stats()})
    return {"_id": jid, "_key": f"!journal!{jid}", "name": name, "pages": page_docs, "folder": None, "sort": sort,
            "ownership": {"default": 0}, "flags": {MODULE: {"campaign": "seven-years"}}, "_stats": stats()}


def build(homebrew_packs):
    items_pack = homebrew_packs[0]
    build_treasures(items_pack)
    npc_docs = npcs.build()
    item_ids = {d["name"]: d["_id"] for d in items_pack.docs if not d["_key"].startswith("!folders")}
    npc_ids = {d["name"]: d["_id"] for d in npc_docs if d["_key"].startswith("!actors")}
    foe_ids = {d["name"]: d["_id"] for d in homebrew_packs[1].docs if d["_key"].startswith("!actors")}
    resolve = resolver(item_ids, npc_ids, foe_ids)
    camp_pages = [("Running the Campaign", resolve(md(RUNNING)))] + [(t, resolve(md(body))) for t, body in YEARS]
    lore_pages = [(t, resolve(md(body))) for t, body in LORE] + gazetteer_pages()
    docs = [journal("The Seven Years: A Campaign (Levels 1-20)", camp_pages, 0),
            journal("The Seven Years: Lore and Places", lore_pages, 100)]
    return [RawPack(npcs.PACK, npc_docs), RawPack(JPACK, docs)]
