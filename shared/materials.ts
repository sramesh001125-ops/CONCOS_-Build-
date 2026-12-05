// Common building materials in India with the unit usually used on site. Users can add their own.
export type Norm = 'cement' | 'steel' | 'sand' | 'aggregate' | 'bricks' | 'tiles' | 'paint';
export interface Material { id: string; cat: string; name: string; unit: string; norm?: Norm }

const group = (cat: string, list: string, norm?: Norm): Material[] =>
  list.split('; ').map((x) => {
    const [name, unit] = x.split(' | ');
    return { id: `${cat}-${name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, ''), cat, name, unit, ...(norm ? { norm } : {}) };
  });

export const MATERIALS: Material[] = [
  ...group('Cement and binding', 'OPC 43 grade cement | bags; OPC 53 grade cement | bags; PPC cement | bags; PSC cement | bags', 'cement'),
  ...group('Cement and binding', 'White cement | kg; Lime | kg; Gypsum plaster | bags; Wall putty | kg; Tile adhesive | bags; Block jointing mortar | bags'),
  ...group('Steel', 'TMT bar 8 mm | kg; TMT bar 10 mm | kg; TMT bar 12 mm | kg; TMT bar 16 mm | kg; TMT bar 20 mm | kg; TMT bar 25 mm | kg; TMT bar 32 mm | kg', 'steel'),
  ...group('Steel', 'Binding wire | kg; MS angle | kg; MS channel | kg; MS flat | kg; MS pipe and tube | kg; Welded mesh | sqft; Welding rods | packets; Nails | kg'),
  ...group('Sand', 'River sand | cft; M-sand | cft; Plaster sand | cft', 'sand'),
  ...group('Aggregates', '10 mm aggregate | cft; 20 mm aggregate | cft; 40 mm aggregate | cft', 'aggregate'),
  ...group('Aggregates', 'Stone dust | cft; Gravel and murrum | cft; Rubble and boulders | cft; Filling soil | cft'),
  ...group('Bricks and blocks', 'Red clay brick | nos; Fly ash brick | nos', 'bricks'),
  ...group('Bricks and blocks', 'AAC block | nos; Solid concrete block | nos; Hollow concrete block | nos; Paver block | nos'),
  ...group('Concrete and chemicals', 'Ready mix concrete M20 | cum; Ready mix concrete M25 | cum; Ready mix concrete M30 | cum; Waterproofing compound | litre; Concrete admixture | litre; Curing compound | litre; Bonding agent | litre'),
  ...group('Wood and shuttering', 'Shuttering plywood | sheets; Timber | cft; Wooden battens | rft; Steel shuttering plates | nos; Props and jacks | nos; Scaffolding pipes | nos; Shutter oil | litre; Commercial plywood | sheets; Block board | sheets; Laminate | sheets'),
  ...group('Flooring and stone', 'Vitrified tiles | sqft; Ceramic floor tiles | sqft; Wall tiles | sqft; Granite | sqft; Marble | sqft; Kota stone | sqft; Tandur stone | sqft', 'tiles'),
  ...group('Flooring and stone', 'Tile grout | kg; Skirting | rft'),
  ...group('Doors, windows and glass', 'Door frame | nos; Door shutter | nos; uPVC window | sqft; Aluminium section | kg; Window grill | kg; Glass | sqft; Hinges | nos; Locks and handles | nos'),
  ...group('Plumbing and sanitary', 'CPVC pipe | metre; uPVC pipe | metre; SWR drainage pipe | metre; GI pipe | metre; Pipe fittings | nos; Valves | nos; Taps and mixers | nos; Water closet | nos; Wash basin | nos; Water tank | nos; Solvent cement | tins'),
  ...group('Electrical', 'Wire 1 sq mm | coils; Wire 1.5 sq mm | coils; Wire 2.5 sq mm | coils; Wire 4 sq mm | coils; Conduit pipe | metre; Switch box | nos; Switches and sockets | nos; MCB | nos; Distribution board | nos; Cable | metre; Light fittings | nos; Fans | nos; Earthing material | sets'),
  ...group('Paint and finishes', 'Primer | litre; Interior emulsion paint | litre; Exterior emulsion paint | litre; Enamel paint | litre; Distemper | kg; Texture finish | kg', 'paint'),
  ...group('Paint and finishes', 'Thinner | litre; Sandpaper | sheets; False ceiling board | sqft'),
  ...group('Road and infrastructure', 'Bitumen VG-30 | tonne; Bitumen emulsion | litre; Granular sub-base (GSB) | cum; Wet mix macadam (WMM) | cum; RCC hume pipe | metre; HDPE pipe | metre; DI pipe | metre; Manhole cover | nos; Kerb stone | nos; Geotextile | sqm; Road marking paint | kg'),
  ...group('Safety and consumables', 'Diesel | litre; Safety helmets | nos; Safety shoes | pairs; Safety belts | nos; Gloves | pairs; Safety net | sqm; Tarpaulin | nos; Cutting and grinding wheels | nos'),
];

// Starting figures per square foot of built-up area for an RCC residential building. They vary widely:
// the engineer should replace them with the project's own estimate.
export const NORMS: Record<Norm, { label: string; unit: string; perSqft: number }> = {
  cement: { label: 'Cement', unit: 'bags', perSqft: 0.4 },
  steel: { label: 'Steel (TMT)', unit: 'kg', perSqft: 4 },
  sand: { label: 'Sand', unit: 'cft', perSqft: 1.5 },
  aggregate: { label: 'Aggregate', unit: 'cft', perSqft: 1.35 },
  bricks: { label: 'Bricks', unit: 'nos', perSqft: 8 },
  tiles: { label: 'Floor and wall tiles or stone', unit: 'sqft', perSqft: 1.3 },
  paint: { label: 'Paint', unit: 'litre', perSqft: 0.18 },
};
