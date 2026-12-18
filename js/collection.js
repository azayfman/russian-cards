import { inspiraggio } from './inspiraggio.js';

// These profiles share the existing motion, audio and contrast controls.
// Background, accent, secondary color, sounds, ambience, particles.
const profiles = {
  night:  ['#080f22','#f2ce76','#71bbec','celestial','night','motes'],
  umber:  ['#120d09','#e5b777','#c46848','court','candle','dust'],
  blue:   ['#081624','#8ecde5','#e7bf79','sea','wind','motes'],
  mist:   ['#0f151c','#bccfd5','#e0b57f','crystal','wind','mist'],
  dawn:   ['#191119','#ffbd83','#79baca','sea','sea','mist'],
  gold:   ['#161008','#edd07b','#b9773f','bronze','hall','motes'],
  snow:   ['#101920','#abdce9','#ddaf87','winter','winter','snow'],
  rose:   ['#1c1016','#efafa2','#e8c27d','glass','birds','dust'],
  garden: ['#0b1713','#b4d6a1','#e6c276','forest','birds','motes'],
  ochre:  ['#181208','#e9c684','#8ab1a1','steppe','wind','dust']
};

// id, title, artist, date, style, profile, focal point, wall text, search terms.
// File-level credits and licenses are in themes/SOURCES.md.
const paintings = [
  ["starry-night","The Starry Night","Vincent van Gogh","1889","Post-Impressionism","night",0.39,"Звёздная ночь. A dark cypress rises from the village into the eddies of the sky.","starry night saint remy stars moon landscape"],
  ["mona-lisa","Mona Lisa","Leonardo da Vinci","c. 1503–19","High Renaissance","umber",0.49,"Мона Лиза. Notice the different heights of the horizon on either side of her face.","la gioconda joconde portrait sfumato lisa gherardini louvre"],
  ["great-wave","The Great Wave off Kanagawa","Katsushika Hokusai","c. 1831","Ukiyo-e","blue",0.47,"Большая волна в Канагаве. In this woodblock print, the crest of a wave curls over three boats and a distant Mount Fuji.","woodcut print wave japan japanese edo sea ocean"],
  ["pearl-earring","Girl with a Pearl Earring","Johannes Vermeer","c. 1665","Dutch Golden Age","blue",0.49,"Девушка с жемчужной серёжкой. Look at the two touches of light that suggest the pearl.","portrait turban tronie baroque"],
  ["wanderer","Wanderer above the Sea of Fog","Caspar David Friedrich","c. 1818","Romanticism","mist",0.48,"Странник над морем тумана. Peaks break through the mist like islands around the solitary traveler.","mountains landscape wanderer fog"],
  ["impression-sunrise","Impression, Sunrise","Claude Monet","1872","Impressionism","dawn",0.58,"Впечатление. Восход солнца. A chain of broken orange strokes carries the sun down into the water.","le havre harbour harbor sea boats sunrise"],
  ["the-kiss","The Kiss","Gustav Klimt","1907–08","Art Nouveau","gold",0.5,"Поцелуй. Rectangles and circles give the two gold robes distinct patterns.","golden period vienna secession symbolism couple portrait lovers"],
  ["hunters","Hunters in the Snow","Pieter Bruegel the Elder","1565","Northern Renaissance","snow",0.44,"Охотники на снегу. Follow the hunters down the hill toward the skaters on the ponds.","winter dogs landscape village"],
  ["peaches","Girl with Peaches","Valentin Serov","1887","Impressionism","rose",0.5,"Девочка с персиками. Vera Mamontova sits in the light of a garden window at Abramtsevo.","portrait vera mamontova russia russian realism"],
  ["night-watch","The Night Watch","Rembrandt van Rijn","1642","Dutch Golden Age","umber",0.48,"Ночной дозор. A hand, a bright sash and a figure in yellow lead the eye through the company.","militia civic guard portrait baroque amsterdam"],
  ["milkmaid","The Milkmaid","Johannes Vermeer","c. 1660","Dutch Golden Age","gold",0.49,"Молочница. The fine stream of milk is the only visible movement in the sunlit kitchen.","kitchen interior genre baroque"],
  ["view-delft","View of Delft","Johannes Vermeer","c. 1660–61","Dutch Golden Age","dawn",0.54,"Вид Делфта. Sunlight touches the distant tower while the near bank lies in shadow.","cityscape river town baroque"],
  ["red-fuji","Red Fuji","Katsushika Hokusai","c. 1830–32","Ukiyo-e","dawn",0.62,"Красная Фудзи. In this woodblock print the mountain turns red beneath a band of patterned clouds.","fine wind clear morning south wind clear sky japan japanese edo mount fuji woodcut print landscape"],
  ["plum-blossoms","Red and White Plum Blossoms","Ogata Kōrin","c. 1710–16","Rinpa","gold",0.46,"Красная и белая слива. Two trees frame a curling stream on a pair of folding screens.","japan japanese edo flowers nature trees screens"],
  ["temeraire","The Fighting Temeraire","J. M. W. Turner","1839","Romanticism","dawn",0.37,"Последний рейс корабля «Отважный». A small steam tug draws the pale warship toward a fiery sunset.","joseph mallord william turner sunset ships thames seascape"],
  ["arnolfini","The Arnolfini Portrait","Jan van Eyck","1434","Northern Renaissance","umber",0.49,"Портрет четы Арнольфини. Look in the convex mirror between the two figures for a second view of the room.","early netherlandish portrait marriage couple interior"],
  ["babel","The Tower of Babel","Pieter Bruegel the Elder","1563","Northern Renaissance","ochre",0.48,"Вавилонская башня. Tiny workers give the spiraling structure its enormous scale.","architecture tower bible vienna"],
  ["annunciation","Annunciation","Leonardo da Vinci","c. 1472–76","Early Renaissance","garden",0.66,"Благовещение. The angel kneels among flowers opposite a carved stone lectern.","angel mary religious landscape garden florence"],
  ["athens","The School of Athens","Raphael","1509–11","High Renaissance","gold",0.5,"Афинская школа. Plato points upward and Aristotle extends his hand toward the ground.","raffaello sanzio fresco vatican philosophers architecture plato aristotle"],
  ["last-supper","The Last Supper","Leonardo da Vinci","1495–98","High Renaissance","umber",0.5,"Тайная вечеря. The lines of the ceiling and walls converge behind Christ.","mural milan christ bible religious"],
  ["lamentation","Lamentation","Giotto di Bondone","c. 1305","Proto-Renaissance","blue",0.33,"Оплакивание Христа. The slope of the rock guides the eye down to the figures gathered below.","medieval trecento fresco padua angels religious"],
  ["wilton","The Wilton Diptych","Unknown artist","c. 1395–99","International Gothic","gold",0.61,"Уилтонский диптих. The kneeling king faces a gathering of angels in blue.","medieval middle ages richard ii angels gold english panel"],
  ["ermine","Lady with an Ermine","Leonardo da Vinci","c. 1489–91","Renaissance","umber",0.52,"Дама с горностаем. The sitter and the animal turn to look in the same direction.","portrait cecilia gallerani animal"],
  ["ambassadors","The Ambassadors","Hans Holbein the Younger","1533","Northern Renaissance","garden",0.5,"Послы. The elongated shape across the foreground is a skull seen at a steep angle.","anamorphosis skull portrait table globe"],
  ["las-meninas","Las Meninas","Diego Velázquez","1656","Baroque","umber",0.5,"Менины. Look for the painter on the left and the royal couple in the mirror.","maids of honour court princess infanta margarita portrait prado"],
  ["saint-matthew","The Calling of Saint Matthew","Caravaggio","1599–1600","Baroque","umber",0.49,"Призвание апостола Матфея. A diagonal beam crosses the room above a pointing hand.","michelangelo merisi chiaroscuro light religious rome"],
  ["prodigal-son","The Return of the Prodigal Son","Rembrandt van Rijn","c. 1668","Dutch Golden Age","umber",0.38,"Возвращение блудного сына. The father rests both hands on the shoulders of his kneeling son.","baroque religious bible hermitage"],
  ["goldfinch","The Goldfinch","Carel Fabritius","1654","Dutch Golden Age","ochre",0.51,"Щегол. A fine chain loops down from the bird’s foot to the perch.","still life bird animal baroque"],
  ["cavalier","The Laughing Cavalier","Frans Hals","1624","Dutch Golden Age","umber",0.5,"Смеющийся кавалер. Golden embroidery catches the light along the sitter’s sleeve.","portrait embroidery lace baroque"],
  ["girl-reading","A Young Girl Reading","Jean-Honoré Fragonard","c. 1770","Rococo","gold",0.53,"Читающая девушка. The bright yellow dress stands out against the soft violet cushion.","book reader portrait interior"],
  ["straw-hat","Self-Portrait in a Straw Hat","Élisabeth Vigée Le Brun","c. 1782","Rococo","rose",0.5,"Автопортрет в соломенной шляпе. The artist holds her palette and brushes beneath a flowered hat.","portrait artist self portrait elisabeth louise neoclassicism women artists"],
  ["horatii","Oath of the Horatii","Jacques-Louis David","1784","Neoclassicism","umber",0.46,"Клятва Горациев. Each of the three arches frames a different group of figures.","classical rome history swords"],
  ["third-may","The Third of May 1808","Francisco Goya","1814","Romanticism","umber",0.38,"Третье мая 1808 года. A lantern illuminates the white shirt and raised arms of the central figure.","francisco de goya madrid war history"],
  ["rain-steam","Rain, Steam and Speed","J. M. W. Turner","1844","Romanticism","mist",0.55,"Дождь, пар и скорость. The railway bridge cuts diagonally through the rain toward the viewer.","joseph mallord william turner great western railway train river bridge landscape"],
  ["hay-wain","The Hay Wain","John Constable","1821","Romanticism","garden",0.46,"Телега для сена. A wagon pauses in the shallow river beside a cottage.","english landscape river trees country"],
  ["sea-of-ice","The Sea of Ice","Caspar David Friedrich","1823–24","Romanticism","snow",0.54,"Море льда. Among the sharp slabs of ice, look for the remains of a ship.","arctic shipwreck frozen winter seascape"],
  ["abbey","The Abbey in the Oakwood","Caspar David Friedrich","1809–10","Romanticism","mist",0.5,"Аббатство в дубовом лесу. The tracery of the ruined window echoes the bare oak branches.","gothic ruins forest winter landscape"],
  ["oxbow","The Oxbow","Thomas Cole","1836","Hudson River School","garden",0.6,"Излучина реки. A bend in the Connecticut River separates the storm from a sunlit valley.","romanticism american landscape connecticut wilderness"],
  ["heart-andes","The Heart of the Andes","Frederic Edwin Church","1859","Hudson River School","garden",0.51,"Сердце Анд. A waterfall draws the eye from the snowy peak to the foreground.","romanticism american landscape ecuador mountains"],
  ["sierra","Among the Sierra Nevada, California","Albert Bierstadt","1868","Hudson River School","dawn",0.49,"В горах Сьерра-Невада. Light pours through the clouds onto a lake beneath the cliffs.","romanticism american landscape mountains deer lake"],
  ["gleaners","The Gleaners","Jean-François Millet","1857","Realism","ochre",0.5,"Сборщицы колосьев. Three women bend low to collect the grain left after harvest.","barbizon fields harvest country"],
  ["flaming-june","Flaming June","Frederic Leighton","1895","Academic art","rose",0.47,"Пылающий июнь. The folds of an orange dress trace the curve of a sleeping figure.","victorian aestheticism woman orange summer"],
  ["woman-parasol","Woman with a Parasol","Claude Monet","1875","Impressionism","garden",0.51,"Дама с зонтиком. Wind catches Camille Monet’s veil and the grass on the hill.","madame monet and her son camille jean portrait summer clouds"],
  ["moulin-galette","Dance at Le Moulin de la Galette","Pierre-Auguste Renoir","1876","Impressionism","rose",0.5,"Бал в Мулен де ла Галетт. Flecks of sunlight fall on dancers and café tables.","bal du moulin montmartre paris crowd"],
  ["luncheon","Luncheon of the Boating Party","Pierre-Auguste Renoir","1880–81","Impressionism","rose",0.45,"Завтрак гребцов. Look for the small dog held at the left end of the table.","river terrace friends dining summer"],
  ["cradle","The Cradle","Berthe Morisot","1872","Impressionism","rose",0.49,"Колыбель. A sheer curtain stretches diagonally between the mother and her sleeping child.","mother baby family interior women artists"],
  ["boating","The Boating Party","Mary Cassatt","1893–94","Impressionism","blue",0.48,"Прогулка на лодке. The sweep of the oar crosses the boat’s yellow benches.","american woman mother child sea water women artists"],
  ["dance-class","The Dance Class","Edgar Degas","1874","Impressionism","rose",0.56,"Танцевальный класс. A rehearsal brings the dancers together around their teacher.","ballet ballerinas paris rehearsal"],
  ["paris-rain","Paris Street, Rainy Day","Gustave Caillebotte","1877","Impressionism","mist",0.63,"Парижская улица в дождливую погоду. The lamppost divides a street full of umbrellas.","paris street rainy day cityscape umbrellas architecture"],
  ["grande-jatte","A Sunday on La Grande Jatte","Georges Seurat","1884–86","Pointillism","garden",0.55,"Воскресный день на острове Гранд-Жатт. Dots of color build the figures along the Seine.","sunday afternoon on the island neo impressionism post impressionism river park"],
  ["cafe-terrace","Café Terrace at Night","Vincent van Gogh","1888","Post-Impressionism","night",0.39,"Ночная терраса кафе. A yellow awning lights the street under a deep blue sky.","arles stars restaurant cafe cityscape"],
  ["rhone","Starry Night over the Rhône","Vincent van Gogh","1888","Post-Impressionism","night",0.52,"Звёздная ночь над Роной. Long gold reflections stretch across the dark water at Arles.","arles river stars night water"],
  ["almond","Almond Blossom","Vincent van Gogh","1890","Post-Impressionism","blue",0.49,"Цветущие ветки миндаля. Pale petals and dark branches spread across the blue sky.","almond blossoms flowers tree spring"],
  ["irises","Irises","Vincent van Gogh","1889","Post-Impressionism","garden",0.39,"Ирисы. A single white flower stands among the blue irises.","flowers garden spring"],
  ["wheatfield","Wheatfield with Crows","Vincent van Gogh","1890","Post-Impressionism","ochre",0.5,"Пшеничное поле с воронами. Three paths split the field beneath a dark sky.","wheat field landscape birds sky"],
  ["adele","Portrait of Adele Bloch-Bauer I","Gustav Klimt","1907","Art Nouveau","gold",0.52,"Портрет Адели Блох-Бауэр I. Hands and face emerge from a field of gold patterns.","woman in gold golden lady vienna secession symbolism"],
  ["zaporozhians","Reply of the Zaporozhian Cossacks","Ilya Repin","1880–91","Realism","umber",0.51,"Запорожцы пишут письмо турецкому султану. The seated scribe is surrounded by laughing faces.","cossacks letter history russian ukrainian peredvizhniki"],
  ["rooks","The Rooks Have Returned","Alexei Savrasov","1871","Realism","mist",0.46,"Грачи прилетели. Birds gather in the bare trees as the snow begins to thaw.","spring winter birds russian landscape peredvizhniki"],
  ["christ-desert","Christ in the Desert","Ivan Kramskoi","1872","Realism","mist",0.5,"Христос в пустыне. A seated figure clasps his hands above a field of stones.","christ in the wilderness religious russian peredvizhniki"],
  ["tiger","Tiger in a Tropical Storm","Henri Rousseau","1891","Naïve art","garden",0.43,"Тигр во время тропической грозы. Slanting rain crosses the leaves above the crouching tiger.","surprised jungle forest animal post impressionism"],
  ["horse-fair","The Horse Fair","Rosa Bonheur","1852–55","Realism","ochre",0.49,"Ярмарка лошадей. The turning horses form a great arc across the foreground.","paris horses animals women artists"],
  ["basket-apples","The Basket of Apples","Paul Cézanne","c. 1893","Post-Impressionism","ochre",0.49,"Корзина яблок. Try following the edge of the table across the folds of white cloth.","still life fruit apples"]
];

function makeTheme([id,name,artist,year,style,profile,focus,note,tags], series = '') {
  const [bg,acc,acc2,sound,amb,p] = profiles[profile];
  const fx = {p, pn:28, pc:[acc,'#f9e9cb'], glow:.15};
  if (profile==='mist'||profile==='dawn') fx.fog=[.11,acc];
  if (profile==='umber'||profile==='gold') fx.flick=.2;
  if (['view-delft','rhone','temeraire','impression-sunrise','sierra','genoese','wave','dresden','isle-dead'].includes(id)) fx.water=[.68,1,.27];
  const medium = style==='Ukiyo-e'?'Woodblock print':style==='Rinpa'?'Folding screens':'';
  return {id,name,artist,year,style,group:style,series,where:medium,note,tags,focus,pan:.44,tone:'dark',
    card:['night','mist','blue'].includes(profile)?'glass':'parchment',bg,acc,acc2,sound,amb,fx};
}

export const collection = [
  ...paintings.map(row => makeTheme(row)),
  ...inspiraggio.map(row => makeTheme(row, 'Inspiraggio'))
];
