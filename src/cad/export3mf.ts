import JSZip from 'jszip';

export interface ThreeMfMeshPart {
  name: string;
  materialName: string;
  colorHex: string;
  vertices: Float32Array;
  triangles: Uint32Array;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeDisplayColor(hex: string): string {
  const clean = hex.trim().replace('#', '');
  if (clean.length === 6) return `#${clean.toUpperCase()}FF`;
  if (clean.length === 8) return `#${clean.toUpperCase()}`;
  return '#888888FF';
}

export async function buildMultiMaterial3MF(
  parts: ReadonlyArray<ThreeMfMeshPart>,
  assemblyName = 'Snapmaker_U1_MultiMaterial',
  bedCenterOffset: [number, number, number] = [135, 85, 0]
): Promise<Blob> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`
  );

  const baseMaterialsXml = parts
    .map(
      (p) =>
        `      <base name="${escapeXml(p.materialName)}" displaycolor="${normalizeDisplayColor(p.colorHex)}" />`
    )
    .join('\n');

  const objectsXml: string[] = [];
  const componentRefs: string[] = [];

  parts.forEach((part, idx) => {
    const objId = idx + 2;
    const vertLines: string[] = [];
    for (let i = 0; i < part.vertices.length; i += 3) {
      vertLines.push(
        `          <vertex x="${part.vertices[i].toFixed(4)}" y="${part.vertices[i + 1].toFixed(4)}" z="${part.vertices[i + 2].toFixed(4)}" />`
      );
    }
    const triLines: string[] = [];
    for (let i = 0; i < part.triangles.length; i += 3) {
      triLines.push(
        `          <triangle v1="${part.triangles[i]}" v2="${part.triangles[i + 1]}" v3="${part.triangles[i + 2]}" />`
      );
    }

    objectsXml.push(`    <object id="${objId}" name="${escapeXml(part.name)}" type="model" pid="1" pindex="${idx}">
      <mesh>
        <vertices>
${vertLines.join('\n')}
        </vertices>
        <triangles>
${triLines.join('\n')}
        </triangles>
      </mesh>
    </object>`);

    componentRefs.push(`        <component objectid="${objId}" />`);
  });

  const assemblyId = parts.length + 2;
  if (parts.length > 1) {
    objectsXml.push(`    <object id="${assemblyId}" name="${escapeXml(assemblyName)}" type="model">
      <components>
${componentRefs.join('\n')}
      </components>
    </object>`);
  }

  const rootObjectId = parts.length > 1 ? assemblyId : 2;
  const [tx, ty, tz] = bedCenterOffset;

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Title">${escapeXml(assemblyName)}</metadata>
  <metadata name="Application">BrickForge brepjs CAD Studio</metadata>
  <resources>
    <basematerials id="1">
${baseMaterialsXml}
    </basematerials>
${objectsXml.join('\n')}
  </resources>
  <build>
    <item objectid="${rootObjectId}" transform="1 0 0 0 1 0 0 0 1 ${tx.toFixed(2)} ${ty.toFixed(2)} ${tz.toFixed(2)}" />
  </build>
</model>`;

  zip.file('3D/3dmodel.model', modelXml);

  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    mimeType: 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml',
  });
}
