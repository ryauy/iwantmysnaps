#!/bin/bash
# Redist builds have no dependency on the developer's Homebrew cellar.
set -euo pipefail
root="$PWD"
export MACOSX_DEPLOYMENT_TARGET=14.0
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
export SDKROOT="$(xcrun --sdk macosx --show-sdk-path)"
export LC_ALL=C
prefix="$root/prefix"
mkdir -p "$prefix"
flags="-mmacosx-version-min=$MACOSX_DEPLOYMENT_TARGET"
(
tar -xf pkgconf.tar.xz
cd pkgconf-3.0.11
./configure --prefix="$prefix" --disable-shared --enable-static
make -j4
make install
)
echo 'local pkgconf built'
(
tar -xf x264.tar.gz
cd x264-b35605ace3ddf7c1a5d67a2eb553f034aef41d55
CC=clang ./configure --prefix="$prefix" --enable-static --disable-cli --disable-opencl --enable-pic --extra-cflags="$flags" --extra-ldflags="$flags"
make -j5
make install
)
echo 'local x264 built'
(
tar -xf ffmpeg.tar.xz
cd ffmpeg-9.1
export PKG_CONFIG_LIBDIR="$prefix/lib/pkgconfig"
./configure \
    --cc=clang \
    --prefix="$prefix" \
    --pkg-config="$prefix/bin/pkgconf" \
    --pkg-config-flags=--static \
    --enable-static \
    --disable-shared \
    --disable-debug \
    --disable-doc \
    --disable-autodetect \
    --disable-network \
    --disable-devices \
    --disable-ffplay \
    --disable-everything \
    --enable-small \
    --enable-gpl \
    --enable-libx264 \
    --enable-zlib \
    --enable-protocol=file,pipe \
    --enable-demuxer=mov,matroska,avi,flv,mpegts,h264,hevc,image2,image2pipe,png_pipe,jpeg_pipe \
    --enable-parser=aac,h264,hevc,mjpeg,mpeg4video,mpegaudio,opus,png,vp8,vp9,av1 \
    --enable-decoder=h264,hevc,aac,aac_latm,mp3,mjpeg,mpeg4,png,opus,vorbis,vp8,vp9,prores,pcm_s16le,pcm_s16be \
    --enable-muxer=mov,mp4 \
    --enable-encoder=libx264,aac \
    --enable-bsf=aac_adtstoasc,extract_extradata,h264_mp4toannexb,hevc_mp4toannexb \
    --enable-filter=overlay,scale,format,null,anull,hflip,vflip,transpose,rotate,crop,pad,aresample,aformat,fps,setsar,setdar,colorspace \
    --extra-cflags="$flags -I$prefix/include" \
    --extra-ldflags="$flags -L$prefix/lib"
make -j5
make install
)
