import { passing } from './sidewalk/match.js'
import { routes } from './sidewalk/routes.js'
import { company } from './sidewalk/company.js'
import { shade } from './sidewalk/shade.js'

export function sidewalk(ctx){
  const outside=[]
  const people=routes(ctx,passing(ctx),outside)
  const cast=company(ctx)
  const draw=shade(ctx,cast.count)
  ctx.tick((t,dt,camera,player)=>draw(t,people(t,dt,camera,player),cast,outside))
}
