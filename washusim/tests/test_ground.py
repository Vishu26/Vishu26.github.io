"""Regression checks on the baked survey surfaces. Run with Python and Pillow."""
import json
from pathlib import Path
import unittest

from PIL import Image

ASSETS = Path(__file__).resolve().parents[1] / 'assets'


class SurveySurfaceTest(unittest.TestCase):
    def test_skylight_reaches_open_pavement_beside_a_bench(self):
        campus = json.loads((ASSETS/'campus.json').read_text())
        west, north, width, depth = campus['cover']
        with Image.open(ASSETS/'walk-joints.png') as joints:
            sky = joints.getchannel('A')
            def visibility(x, z):
                return sky.getpixel((int((x-west)*sky.width/width), int((z-north)*sky.height/depth)))
            x, z, *_ = campus['benches'][0]
            self.assertLess(visibility(x, z), 205)
            self.assertGreater(visibility(x+3, z), 244)

    def test_reflection_atlas_separates_open_sky_from_local_objects_in_both_seasons(self):
        with Image.open(ASSETS/'materials/window-reflections.webp') as atlas:
            mask = atlas.getchannel('A')
            height = mask.height // 6
            for row in (0, 1):
                self.assertEqual(mask.getpixel((mask.width//2, row*height+3)), 0)
                self.assertEqual(mask.getpixel((mask.width//2, (row+1)*height-4)), 255)

    def test_mallinckrodt_bus_wheels_stand_on_the_road_beside_the_waiting_pad(self):
        l,t,w,h = json.loads((ASSETS/'campus.json').read_text())['cover']
        with Image.open(ASSETS/'ground-cover.png') as cover:
            def material(x,z):
                return cover.getpixel((int((x-l)*cover.width/w),int((z-t)*cover.height/h)))
            for x,z in [(-270.6,112.7),(-270.8,114.7),(-263.7,113.5),(-264,115.5)]:
                self.assertGreater(material(x,z)[1],128)
            self.assertGreater(material(-258.3,118.8)[0],220)

    def test_brookings_arch_brick_meets_the_pale_landing_before_the_inlay(self):
        l, t, w, h = json.loads((ASSETS/'campus.json').read_text())['cover']
        with Image.open(ASSETS/'ground-cover.png') as cover, Image.open(ASSETS/'ground-detail.png') as detail:
            def sample(image,x,z):
                return image.getpixel((int((x-l)*image.width/w),int((z-t)*image.height/h)))
            for x,z in [(72,-3.4),(81.4,-2.2),(88,-1.35)]:
                self.assertGreater(sample(cover,x,z)[2],185)
            for x,z in [(93.9,-.825),(96.43,-.825),(98.9,-.825)]:
                self.assertLess(sample(cover,x,z)[2],20)
                self.assertGreater(sample(detail,x,z)[0],230)
        with Image.open(ASSETS/'materials/brookings-inlay.webp') as art:
            art=art.convert('RGBA')
            self.assertEqual(art.getpixel((0,0))[3],0)
            for x,y in [(512,512),(50,512),(512,950)]:
                self.assertEqual(art.getpixel((x,y))[3],255)
            for y in (80,920):
                r,g,b,_=art.getpixel((512,y))
                self.assertGreater(r,b+14)

    def test_skinker_arch_is_paved_and_the_removed_southern_shortcut_is_absent(self):
        campus = json.loads((ASSETS/'campus.json').read_text())
        l, t, w, h = campus['cover']
        west, north, east, south = campus['bounds']
        with Image.open(ASSETS/'ground-cover.png') as cover, Image.open(ASSETS/'map-paths.png') as paths:
            street = paths.convert('RGBA')
            # Center of the vault, former cut through the wall, and its former lawn approach.
            for x,z,paved in [(395.54,-91.27,True),(403.25,-57.10,False),(428.06,-54.01,False)]:
                pixel = (int((x-l)*cover.width/w),int((z-t)*cover.height/h))
                xy = (int((x-west)*street.width/(east-west)),int((z-north)*street.height/(south-north)))
                self.assertEqual(cover.getpixel(pixel)[0] > 128,paved)
                self.assertEqual(street.getpixel(xy)[3] > 128,paved)

    def test_clock_plaza_pavers_stop_at_the_planter_and_sidewalk(self):
        l, t, w, h = json.loads((ASSETS/'campus.json').read_text())['cover']
        with Image.open(ASSETS/'ground-cover.png') as cover:
            def surface(x, z):
                return cover.getpixel((int((x-l)*cover.width/w), int((z-t)*cover.height/h)))
            self.assertGreater(surface(-571.42, 290.40)[2], 240)
            self.assertLess(max(surface(-563.42, 288.54)), 16)
            self.assertGreater(surface(-555.5, 310)[0], 240)

    def test_paired_crossing_lines_remain_separate_at_walking_distance(self):
        l, t, w, h = json.loads((ASSETS/'campus.json').read_text())['cover']
        with Image.open(ASSETS/'ground-detail.png') as detail:
            def rail_distance(x, z):
                # Match the GPU's bilinear sample between texel centers.
                u, v = (x-l)*detail.width/w-.5, (z-t)*detail.height/h-.5
                col, row = int(u), int(v)
                a = sum(detail.getpixel((col+i, row+j))[3] *
                        (1-abs(u-col-i))*(1-abs(v-row-j)) for i in (0,1) for j in (0,1))
                return (0.75-a/255)*6
            self.assertGreater(rail_distance(-442.743, 117.323), .9)
            for x,z in [(-441.501, 117.466), (-443.984, 117.18)]:
                self.assertLess(abs(rail_distance(x,z)), .04)

    def test_swamp_and_encircling_walk_keep_the_same_edges_on_both_maps(self):
        campus = json.loads((ASSETS/'campus.json').read_text())
        l, t, w, h = campus['cover']
        bounds = campus['bounds']
        with Image.open(ASSETS/'ground-cover.png') as cover, Image.open(ASSETS/'map-paths.png') as paths:
            street = paths.convert('RGBA')
            # Survey 1843 exports its interior lawn rings as separate reversed shells.
            # Unioning them turns the central South 40 lawn into one concrete slab.
            for x, z, paved in [(-731,430,False),(-720.87,413.3,False),(-726.42,379.31,True)]:
                pixel = (int((x-l)*cover.width/w),int((z-t)*cover.height/h))
                xy = (int((x-bounds[0])*street.width/(bounds[2]-bounds[0])),
                      int((z-bounds[1])*street.height/(bounds[3]-bounds[1])))
                self.assertEqual(max(cover.getpixel(pixel)) > 128, paved)
                self.assertEqual(street.getpixel(xy)[3] > 128, paved)


if __name__ == '__main__':
    unittest.main()
