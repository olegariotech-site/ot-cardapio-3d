from pathlib import Path
import json, math
from pxr import Usd,UsdGeom,Gf
catalog=json.loads(Path('catalog.json').read_text())['products']
glb={x['id']:x for x in json.loads(Path('test-results/glb-dimensions.json').read_text())}
rows=[]
for p in catalog:
    stage=Usd.Stage.Open(str(Path(p['assets']['usdz']).resolve()))
    assert stage and UsdGeom.GetStageUpAxis(stage)=='Y'
    meters=UsdGeom.GetStageMetersPerUnit(stage);cache=UsdGeom.XformCache();low=[math.inf]*3;high=[-math.inf]*3;count=0
    for prim in stage.Traverse():
        if prim.IsA(UsdGeom.Mesh):
            transform=cache.GetLocalToWorldTransform(prim)
            for point in UsdGeom.Mesh(prim).GetPointsAttr().Get():
                world=transform.Transform(Gf.Vec3d(*point))
                for n in range(3):low[n]=min(low[n],world[n]*meters);high[n]=max(high[n],world[n]*meters)
                count+=1
    size=[high[n]-low[n] for n in range(3)]
    assert count and abs(size[0]-p['physical']['widthM'])<.0001,(p['id'],size)
    for n,key in enumerate(['widthM','heightM','depthM']):assert abs(size[n]-glb[p['id']][key])<.0002,(p['id'],'GLB/USDZ mismatch',key)
    rows.append({'id':p['id'],'USDZWorldMeters':size,'allHierarchyTransformsApplied':True})
Path('test-results/usdz-dimensions.json').write_text(json.dumps(rows,indent=2))
print('PASS 15 independently transformed USDZ dimensions; burger width =',next(r for r in rows if r['id']=='hamburguer')['USDZWorldMeters'][0])
