#!/usr/bin/env bash
# Уменьшенные текстуры для телефонов (пресеты «Низкая»/«Средняя»):
#   public/textures/m/*      — 512 px (roughness — 256 px), JPEG
#   public/models/rifle/*_m  — текстуры ружья 512 px + копия .gltf, ссылающаяся на них
# Нужен только встроенный в macOS `sips`. Запускать после замены исходных текстур.
set -euo pipefail
cd "$(dirname "$0")/../public"
mkdir -p textures/m textures/m/foliage models/rifle/textures_m
for f in textures/*.jpg; do
  name=$(basename "$f")
  size=512; [[ "$name" == *_rough.jpg ]] && size=256
  sips -Z $size -s format jpeg -s formatOptions 78 "$f" --out "textures/m/$name" >/dev/null
done
for f in textures/foliage/*.png; do sips -Z 256 "$f" --out "textures/m/foliage/$(basename "$f")" >/dev/null; done
for f in models/rifle/textures/*.jpg; do sips -Z 512 -s format jpeg -s formatOptions 80 "$f" --out "models/rifle/textures_m/$(basename "$f")" >/dev/null; done
sed 's#"textures/#"textures_m/#g' models/rifle/bolt_action_rifle.gltf > models/rifle/bolt_action_rifle_m.gltf
du -sh textures/m models/rifle/textures_m
