import numpy as np
from i18n import tr

LEVELS=tuple(i/10000 for i in range(20,81,5))

def surface_band(rho):
    """Grid vertices around every supported contour, with room for interpolated colours."""
    mask=np.zeros(rho.shape,dtype=bool)
    for axis in range(3):
        a=[slice(None)]*3;b=a.copy();a[axis]=slice(None,-1);b[axis]=slice(1,None)
        a,b=tuple(a),tuple(b)
        x,y=rho[a],rho[b]
        touches=(np.minimum(x,y)<=LEVELS[-1])&(np.maximum(x,y)>=LEVELS[0])
        mask[a]|=touches
        mask[b]|=touches
    # Two cells around the band cover the display mesh's smoothing and trilinear stencil.
    for axis in range(3):
        old=mask.copy()
        for distance in (1,2):
            a=[slice(None)]*3;b=a.copy();a[axis]=slice(None,-distance);b[axis]=slice(distance,None)
            a,b=tuple(a),tuple(b)
            mask[a]|=old[b];mask[b]|=old[a]
    return mask

def surface_statistics(rho,potential,level=.002):
    rho=np.asarray(rho);potential=np.asarray(potential);sample=[]
    for axis in range(3):
        a=[slice(None)]*3;b=a.copy();a[axis]=slice(None,-1);b[axis]=slice(1,None);a,b=tuple(a),tuple(b)
        x,y=rho[a],rho[b];mask=((x-level)*(y-level)<=0)&(np.abs(x-y)>1e-14)
        t=(level-x[mask])/(y[mask]-x[mask]);sample.append(potential[a][mask]+t*(potential[b][mask]-potential[a][mask]))
    values=np.concatenate(sample)
    if len(values)<10 or not np.isfinite(values).all():raise ValueError(tr('Die Potentialwerte auf dieser Dichtefläche konnten nicht bestimmt werden.','The potential values on this density surface could not be determined.'))
    low,high=np.quantile(values,[.01,.99]);pad=max((high-low)*.08,.0002)
    minimum,maximum=float(values.min()),float(values.max())
    bounds=[float(low-pad),float(high+pad)]
    if minimum<0<maximum:
        bounds[0]=min(bounds[0],-min(-minimum,pad));bounds[1]=max(bounds[1],min(maximum,pad))
    elif minimum>=0:
        bounds[0]=max(0.,bounds[0])
    elif maximum<=0:
        bounds[1]=min(0.,bounds[1])
    return dict(isovalue=level,minimum=minimum,maximum=maximum,p01=float(low),p99=float(high),suggestedRange=bounds,sampleCount=int(len(values)),nearlyUniform=bool(high-low<.0005))
