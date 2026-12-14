// Assemble the scene pack: the sky and mural paintings plus the hero's
// compressed, skinned mesh, in a single binary resource.
import {writeFile,mkdir} from 'node:fs/promises'
import {NodeIO,Logger} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {dedup,meshopt,prune,resample} from '@gltf-transform/functions'
import {MeshoptEncoder,MeshoptDecoder} from 'meshoptimizer'
import sharp from 'sharp'

await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready])
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder})

async function encode(doc){
  doc.setLogger(new Logger(Logger.Verbosity.ERROR))
  await doc.transform(prune(),dedup(),resample(),
    meshopt({encoder:MeshoptEncoder,level:'high',quantizePosition:16,quantizeNormal:12,quantizeTexcoord:15}))
  return Buffer.from(await io.writeBinary(doc))
}

// The scene index contains the glTF description. Only the embedded buffer
// follows the paintings, without a model container or any external URIs.
function split(bytes){
  const end=20+bytes.readUInt32LE(12)
  const descriptor=JSON.parse(bytes.subarray(20,end))
  if(bytes.toString('ascii',end+4,end+7)!=='BIN'||
    bytes.readUInt32LE(end)+end+8!==bytes.length||
    [...descriptor.buffers,...(descriptor.images||[])].some(x=>x.uri))throw Error('Invalid scene block')
  return {descriptor,bytes:bytes.subarray(end+8)}
}

async function pack(){
  // The hero is built in Blender by scripts/hero.py and kept in art/.
  const doc=await io.read('art/hero.glb').catch(()=>{
    throw Error('Missing art/hero.glb. Run npm run hero.')
  })
  const {descriptor,bytes}=split(await encode(doc))
  const node=descriptor.nodes.find(n=>n.name==='Hero')
  if(descriptor.meshes.length!==1||node?.mesh!==0||!descriptor.skins?.length||
    !('_PART' in descriptor.meshes[0].primitives[0].attributes)||
    !descriptor.extensionsRequired.includes('EXT_meshopt_compression'))throw Error('Unexpected hero rig')
  const paintings=[],images=[]
  async function add(name,path){
    if(paintings.some(([key])=>key===name))throw Error('Duplicate painting '+name)
    const image=await sharp(path).webp({quality:96,alphaQuality:100,smartSubsample:true}).toBuffer()
    paintings.push([name,image.length])
    images.push(image)
    console.log(name,Math.round(image.length/1024)+' KiB')
  }
  await add('sundown','art/sundown.webp')
  await add('east','art/east.webp')
  await add('flight','art/flight.webp')
  const index=Buffer.from(JSON.stringify({paintings,descriptor}))
  const header=Buffer.alloc(4)
  header.writeUInt32LE(index.length)
  const pack=Buffer.concat([header,index,...images,bytes])
  await mkdir('out',{recursive:true})
  await writeFile('out/pack.bin',pack)
  console.log('Scene',Math.round(pack.length/1024)+' KiB')
  // The neo-city props (scripts/props.py), compressed alongside.
  const props=await encode(await io.read('art/props.glb'))
  await writeFile('out/props.glb',props)
  console.log('Props',Math.round(props.length/1024)+' KiB')
  const car=await encode(await io.read('art/car.glb'))
  await writeFile('out/car.glb',car)
  console.log('Car',Math.round(car.length/1024)+' KiB')
}

await pack()
