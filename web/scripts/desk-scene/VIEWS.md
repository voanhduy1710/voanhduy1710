# The twelve views outside the window: where each picture comes from

All twelve were made for this site: modelled in code and path-traced with Blender's Cycles. No photographs, no downloaded models,
no image generator, no logos and no people. The only outside source is the Moon's surface (`moon.jpg`): NASA's CGI Moon Kit,
public domain, see `web/THIRD_PARTY_NOTICES.md`.

| id | Shown as | Made by | Outside source |
| --- | --- | --- | --- |
| `hanoi` (default) | Hanoi at night: Hoan Kiem Lake and Turtle Tower | `city.py` | Moon map |
| `rain` | Old street in the rain | `views.py rain` | none |
| `hoian` | Hoi An lanterns | `views.py hoian` | Moon map |
| `halong` | Ha Long Bay | `views.py halong` | Moon map |
| `sapa` | Sa Pa rice terraces | `views.py sapa` | none |
| `fuji` | Mount Fuji, Japan: the mountain with snow, a red pagoda, a small town and cherry blossoms | `views.py fuji` | none |
| `beach` | Tropical beach | `views.py beach` | Moon map |
| `aurora` | Northern lights | `views.py aurora` | none |
| `neon` | Neon city (an imaginary one) | `views.py neon` | Moon map |
| `cappadocia` | Cappadocia, Turkey: hot-air balloons at night over the rock chimneys and cave houses | `abroad.py cappadocia` | none |
| `santorini` | Santorini, Greece: white houses and blue domes on the cliff at blue hour | `abroad.py santorini` | none |
| `petra` | Petra, Jordan: the Treasury at night, lit by candles | `abroad.py petra` | none |

They are impressions of these places, not exact copies of a spot.

## Making one again

```
python views.py work <id> renders/<id>.png 2048 24        # work/src/moon.jpg must be there; 5 to 20 minutes each
python abroad.py work <id> renders/<id>.png 2048 16       # cappadocia, santorini and petra
python pack_views.py renders ../../public/desk/views      # full, half size and thumbnail
```

Rock or stars that reach the upper edge of a picture would be smeared upwards over the top of the window. For Petra and Cappadocia a strip
above the finished picture is rendered and joined to it, for example `TOP=renders/petra-first.png python abroad.py work petra renders/petra.png 2048 16`; `viewPlate`
in `lib/desk/views.ts` hangs them as taller pictures.

`viewlib.py` holds what both files use: materials, shapes, plants, sky, camera and render.

A new view needs: a function in `views.py` or `abroad.py`, its id, names and texts in `src/lib/desk/views.ts`, and a row here. Keep it at night,
dusk or in dim light: the light in the room is baked for a night outside.
