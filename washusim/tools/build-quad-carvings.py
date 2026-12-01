"""Pack rectified reliefs from Doc2129's Brookings Quad and Baili Min's Cupples I.

Usage: python tools/build-quad-carvings.py Brookings_Quad.jpg Cupples_I_Building.jpg
Source photographs and the license for each output are listed in CREDITS.md.
"""
import sys
from pathlib import Path
from PIL import Image, ImageFilter, ImageOps, ImageStat

ROOT = Path(__file__).resolve().parents[1] / 'assets' / 'materials'


def relief(image, corners):
    # PIL QUAD uses upper left, lower left, lower right, upper right.
    tl, tr, br, bl = corners
    crop = image.transform((248, 248), Image.Transform.QUAD, (*tl, *bl, *br, *tr), Image.Resampling.BICUBIC)
    gray = ImageOps.grayscale(crop)
    shade = gray.filter(ImageFilter.GaussianBlur(41))
    average = ImageStat.Stat(shade).mean[0]
    corrected = Image.new('L', gray.size)
    corrected.putdata([min(255, max(0, round(182 + (a - b) * .91 + (b - average) * .28)))
                       for a, b in zip(gray.getdata(), shade.getdata())])
    return ImageOps.colorize(corrected, (56, 49, 43), (248, 240, 219))


def photographed_bay(image, columns):
    # Four architectural lines on the east elevation, in the original image.
    # Register the limestone surround to the actual opening in the model.
    def point(x, row):
        intercept, slope = [(525,.470),(564,.477),(1077,.234),(1225,.176)][row]
        return x, intercept + slope*x
    target_x, target_y = [4,60,196,252], [4,55,440,508]
    tile = Image.new('RGB',(256,512))
    for j in range(3):
        for i in range(3):
            x, end = columns[i:i+2]
            # The jambs have a reveal of their own. Leave the photographed
            # edge of the glass off the neighboring stone faces.
            if j==1 and i==0: end -= (columns[2]-columns[1])*.045
            if j==1 and i==2: x += (columns[2]-columns[1])*.045
            quad = [*point(x,j), *point(x,j+1), *point(end,j+1), *point(end,j)]
            patch = image.transform((target_x[i+1]-target_x[i],target_y[j+1]-target_y[j]),
                                    Image.Transform.QUAD,quad,Image.Resampling.BICUBIC)
            tile.paste(patch,(target_x[i],target_y[j]))
    crop = tile.crop((4,4,252,508))
    tile = crop.resize((256,512))
    tile.paste(crop,(4,4))
    return tile


def sheet(name, tiles, bays=()):
    out = Image.new('RGB', (1024, 1024) if bays else (512, 512))
    for i, (image, corners) in enumerate(tiles):
        tile = relief(image, corners)
        # Extend edge pixels into a gutter so lower mip levels retain the border.
        cell = tile.resize((256, 256)); cell.paste(tile, (4, 4))
        out.paste(cell, (i % 2 * 256, i // 2 * 256))
    for i, bay in enumerate(bays):
        out.paste(bay,(256*i,512))
    out.save(ROOT / name, quality=94, method=6)
    preview = Path(name).stem + '-low.webp'
    out.resize((out.width//8, out.height//8), Image.Resampling.LANCZOS).save(ROOT / preview, quality=84, method=6)


def box(l, t, r, b):
    return [(l, t), (r, t), (r, b), (l, b)]


if __name__ == '__main__':
    quad = Image.open(sys.argv[1]).convert('RGB').resize((3103, 2750))
    center = Image.open(ROOT / 'ridgley-center.webp').convert('RGB')
    bays = [photographed_bay(quad,x) for x in [(158,262,442,496),(496,551,696,736),
                                               (736,779,895,927),(927,959,1050,1064)]]
    sheet('ridgley-carvings.webp', [
        (center, [(160, 364), (237, 369), (237, 413), (160, 409)]),
        (center, [(82, 302), (153, 292), (153, 331), (82, 341)]),
        (center, [(136, 88), (230, 103), (230, 130), (136, 119)]),
        (quad, [(1173, 776), (1239, 801), (1230, 900), (1171, 869)]),
    ], bays)
    cupples = Image.open(sys.argv[2]).convert('RGB').resize((576, 768))
    sheet('cupples-carvings.webp', [
        (cupples, box(132, 305, 432, 391)), (cupples, box(181, 415, 383, 518)),
        (cupples, box(131, 431, 177, 504)), (cupples, box(198, 398, 380, 413)),
    ])
