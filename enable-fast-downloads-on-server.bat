@echo off
title CSHighlite - faster downloads from the server (TCP BBR)
echo.
echo  Turns on TCP BBR on the server. Downloads (demos for the render worker, videos for
echo  users) stay fast on lossy connections instead of slowing down to 1-2 Mbit/s.
echo  Safe, standard Linux setting; it stays on after a restart.
echo  Type the server password once when asked.
echo.
ssh -o StrictHostKeyChecking=accept-new root@13.140.191.179 "modprobe tcp_bbr 2>/dev/null; printf 'net.core.default_qdisc=fq\nnet.ipv4.tcp_congestion_control=bbr\n' > /etc/sysctl.d/90-bbr.conf && sysctl -p /etc/sysctl.d/90-bbr.conf && echo && echo Now using: $(sysctl -n net.ipv4.tcp_congestion_control)"
echo.
echo  If it says "Now using: bbr", it worked. New downloads are fast right away.
pause
