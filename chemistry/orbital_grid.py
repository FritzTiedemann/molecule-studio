"""Finite-grid diagnostics and probability isovalues, never synthetic orbital shapes."""
import numpy as np
from i18n import tr

def inspect_cube(text):
 lines=text.splitlines();atoms=int(lines[2].split()[0]);shape=tuple(abs(int(lines[i].split()[0])) for i in (3,4,5));offset=6+abs(atoms)
 if atoms<0:
  if int(lines[offset].split()[0])!=1:raise ValueError(tr('Genau ein Orbital pro Gitter verwenden.','Use exactly one orbital per grid.'))
  offset+=1
 values=np.fromstring(' '.join(lines[offset:]),sep=' ')
 if values.size!=np.prod(shape) or not np.isfinite(values).all():raise ValueError(tr('Das Orbitalgitter ist unvollständig.','The orbital grid is incomplete.'))
 vectors=np.array([[float(x) for x in lines[i].split()[1:4]] for i in (3,4,5)]);cell=abs(float(np.linalg.det(vectors)))
 if not np.isfinite(cell) or cell<=0:raise ValueError(tr('Die Gitterzellen sind ungültig.','The grid cells are invalid.'))
 rho=values**2;norm=float(rho.sum()*cell);grid=values.reshape(shape)
 boundary=float(max(np.max(np.abs(grid[0])),np.max(np.abs(grid[-1])),np.max(np.abs(grid[:,0])),np.max(np.abs(grid[:,-1])),np.max(np.abs(grid[:,:,0])),np.max(np.abs(grid[:,:,-1]))))
 reliable=abs(norm-1)<.05 and boundary<.003;enclosures=[]
 if reliable:
  sorted_values=np.sort(np.abs(values))[::-1];cumulative=np.cumsum(sorted_values**2)*cell
  for fraction in (.8,.85,.9,.95):
   if cumulative[-1]<fraction:continue
   i=min(int(np.searchsorted(cumulative,fraction)),len(sorted_values)-1);level=float(sorted_values[i]);enclosures.append(dict(probability=fraction,isovalue=level,gridProbability=float(rho[rho>=level**2].sum()*cell)))
 return dict(gridIntegral=norm,gridPoints=values.size,boundaryAmplitude=boundary,enclosures=enclosures,probabilityReliable=reliable,amplitudeUnits='bohr^(-3/2)',densityUnits='bohr^(-3)',note=tr('Die Flächengröße beruht auf dem Integral von |ψ|² im endlichen Anzeigegitter. Prozentwerte sind numerische Näherungen; die analytische Normierung der Wellenfunktion bleibt maßgeblich. Die globale Phase ist beliebig.','The surface size is based on the integral of |ψ|² in the finite display grid. Percentages are numerical approximations; the analytical normalisation of the wave function is what counts. The global phase is arbitrary.'))
